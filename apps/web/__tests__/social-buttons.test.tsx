import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setViewport } from "@binah/ui/test/viewport";
import { renderWithIntl } from "./intl";

const replace = vi.fn();
const refresh = vi.fn();
let search = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace, refresh }),
  usePathname: () => "/books/les-impatientes",
  useSearchParams: () => search,
}));

const { AuthModal } = await import("@/components/auth/auth-modal");
const { socialHref, socialNotice } = await import("@/lib/social");
const { CompleteEmail } = await import("@/components/account/complete-email");

const fetchMock = vi.fn<typeof fetch>();
const answer = (status: number, body: unknown = {}) =>
  fetchMock.mockResolvedValueOnce(
    new Response(status === 202 ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
  );

beforeEach(() => {
  for (const fn of [replace, refresh, fetchMock]) fn.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  window.history.replaceState(null, "", "/");
  setViewport(1440);
});

async function openModal(query: string, providers: ("google" | "facebook")[]) {
  search = new URLSearchParams(query);
  renderWithIntl(<AuthModal signedIn={false} providers={providers} />);
  return within(await screen.findByRole("dialog"));
}

describe("Google and Facebook buttons (Connexion boards)", () => {
  it("no provider configured: no button and no « ou » separator", async () => {
    const m = await openModal("modal=login", []);
    expect(m.queryByRole("link", { name: /Continuer avec/ })).toBeNull();
    expect(m.queryByText("ou avec votre email")).toBeNull();
  });

  it("both configured: « Google » and « Facebook », side by side, above the separator, carrying next", async () => {
    const m = await openModal("modal=login&next=%2Fcart", ["google", "facebook"]);
    const google = m.getByRole("link", { name: "Continuer avec Google" });
    expect(google).toHaveTextContent("Google");
    expect(google).toHaveAttribute("href", "/api/v1/auth/social/google?next=%2Fcart");
    expect(m.getByRole("link", { name: "Continuer avec Facebook" })).toHaveAttribute("href", "/api/v1/auth/social/facebook?next=%2Fcart");
    expect(google.parentElement).toHaveClass("grid-cols-2");
    const separator = m.getByText("ou avec votre email");
    expect(google.compareDocumentPosition(separator) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("no next: the buttons come back to this page, without the modal", async () => {
    const m = await openModal("modal=login&q=amal", ["google"]);
    expect(m.getByRole("link", { name: "Continuer avec Google" })).toHaveAttribute(
      "href",
      `/api/v1/auth/social/google?next=${encodeURIComponent("/books/les-impatientes?q=amal")}`,
    );
  });

  it("only Google: one full-width button", async () => {
    const m = await openModal("modal=signup", ["google"]);
    expect(m.getByRole("link", { name: "Continuer avec Google" }).parentElement).not.toHaveClass("grid-cols-2");
    expect(m.queryByRole("link", { name: "Continuer avec Facebook" })).toBeNull();
  });

  it("the start link keeps only a path of this site", () => {
    expect(socialHref("google", "https://evil.example")).toBe("/api/v1/auth/social/google");
    expect(socialHref("google", null)).toBe("/api/v1/auth/social/google");
  });
});

describe("a sign-in that came back to /login", () => {
  it.each([
    ["failed", "google", "La connexion avec Google n’a pas abouti. Réessayez, ou utilisez votre email."],
    ["cancelled", "google", "Connexion annulée."],
    ["email_exists", "facebook", "Un compte existe déjà avec cette adresse. Connectez-vous d’abord comme d’habitude"],
    ["already_linked", "facebook", "Ce compte Binah Shelf est déjà relié à un autre compte Facebook."],
  ])("social=%s says it in French", async (social, provider, text) => {
    const m = await openModal(`modal=login&social=${social}&provider=${provider}`, ["google", "facebook"]);
    expect(m.getByRole("alert")).toHaveTextContent(text);
  });

  it("an unknown reason or provider shows nothing", () => {
    expect(socialNotice("<script>", "google")).toBeNull();
    expect(socialNotice("failed", "twitter")).toBeNull();
  });
});

describe("/complete-email", () => {
  it("offers the address the provider gave, from this browser's waiting sign-in", async () => {
    answer(200, { provider: "facebook", email: "paul@example.com" });
    renderWithIntl(<CompleteEmail token="" provider="facebook" />);
    await waitFor(() => expect(screen.getByLabelText("Email")).toHaveValue("paul@example.com"));
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/auth/social/pending");
  });

  it("asks for an address and sends it; then says to open the link in this browser", async () => {
    answer(400, { error: { code: "SOCIAL_LINK_INVALID" } });
    answer(202);
    renderWithIntl(<CompleteEmail token="" provider="facebook" />);
    expect(screen.getByText(/Facebook ne nous a pas donné d’adresse email/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: " Paul@Example.com " } });
    fireEvent.click(screen.getByRole("button", { name: "Recevoir le lien" }));
    expect(await screen.findByText(/Ouvrez-le dans ce navigateur/)).toBeInTheDocument();
    expect(fetchMock.mock.calls[1]![0]).toBe("/api/v1/auth/social/email");
    expect(JSON.parse(fetchMock.mock.calls[1]![1]!.body as string)).toEqual({ email: "paul@example.com" });
  });

  it("no sign-in waiting in this browser: says to start again", async () => {
    answer(400, { error: { code: "SOCIAL_LINK_INVALID" } });
    answer(400, { error: { code: "SOCIAL_LINK_INVALID" } });
    renderWithIntl(<CompleteEmail token="" provider="facebook" />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "paul@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Recevoir le lien" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/ouvert dans un autre navigateur/);
  });

  it("the link: nothing on arrival, « Confirmer mon adresse » signs in and goes on to next", async () => {
    window.history.replaceState(null, "", "/complete-email?token=tok");
    renderWithIntl(<CompleteEmail token="tok" provider={null} />);
    expect(fetchMock).not.toHaveBeenCalled();
    await waitFor(() => expect(window.location.search).toBe(""));
    answer(200, { next: "/shelf" });
    fireEvent.click(screen.getByRole("button", { name: "Confirmer mon adresse" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/shelf"));
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/auth/social/email/confirm");
    expect(JSON.parse(fetchMock.mock.calls[0]![1]!.body as string)).toEqual({ token: "tok" });
  });

  it("a next from the answer is a path of this site only", async () => {
    renderWithIntl(<CompleteEmail token="tok" provider={null} />);
    answer(200, { next: "https://evil.example" });
    fireEvent.click(screen.getByRole("button", { name: "Confirmer mon adresse" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
  });

  it("a link from another browser is refused with a way back", async () => {
    renderWithIntl(<CompleteEmail token="tok" provider={null} />);
    answer(400, { error: { code: "SOCIAL_LINK_INVALID" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmer mon adresse" }));
    expect(await screen.findByText(/ouvert dans un autre navigateur/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Retour à la connexion" })).toHaveAttribute("href", "/login");
  });
});
