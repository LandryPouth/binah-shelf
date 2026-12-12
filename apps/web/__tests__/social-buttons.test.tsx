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

  it("in the drawer at 390 px too: both buttons, full labels", async () => {
    setViewport(390);
    search = new URLSearchParams("modal=login");
    renderWithIntl(<AuthModal signedIn={false} providers={["google", "facebook"]} />);
    const drawers = await screen.findAllByRole("dialog");
    const drawer = drawers.at(-1)!;
    expect(drawer).toHaveAttribute("data-overlay-mode", "drawer");
    expect(within(drawer).getByRole("link", { name: "Continuer avec Google" })).toBeInTheDocument();
    expect(within(drawer).getByRole("link", { name: "Continuer avec Facebook" })).toBeInTheDocument();
  });

  it("a tapped button says « Un instant… » and sends nothing more; back from the provider, it is ready again", async () => {
    const m = await openModal("modal=login", ["google", "facebook"]);
    const google = m.getByRole("link", { name: "Continuer avec Google" });
    // jsdom does not navigate: the click handler runs, the default is kept or prevented.
    const first = new MouseEvent("click", { bubbles: true, cancelable: true });
    google.dispatchEvent(first);
    await waitFor(() => expect(google).toHaveAttribute("aria-busy", "true"));
    expect(google).toHaveTextContent("Un instant…");
    expect(first.defaultPrevented).toBe(false);
    const again = new MouseEvent("click", { bubbles: true, cancelable: true });
    m.getByRole("link", { name: "Continuer avec Facebook" }).dispatchEvent(again);
    expect(again.defaultPrevented).toBe(true);
    window.dispatchEvent(new Event("pageshow"));
    await waitFor(() => expect(google).not.toHaveAttribute("aria-busy"));
    expect(google).toHaveTextContent("Google");
  });

  it.each([
    ["Ctrl", { ctrlKey: true }],
    ["Cmd", { metaKey: true }],
    ["Shift", { shiftKey: true }],
    ["middle button", { button: 1 }],
  ])("a %s click opens a new tab: this page's button stays ready", async (_label, init) => {
    const m = await openModal("modal=login", ["google"]);
    const google = m.getByRole("link", { name: "Continuer avec Google" });
    google.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(google).not.toHaveAttribute("aria-busy");
    expect(google).toHaveTextContent("Google");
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
    ["email_exists", "facebook", "Un compte existe déjà avec cette adresse. Connectez-vous comme d’habitude"],
    ["already_linked", "facebook", "Ce compte Binah Shelf est déjà relié à un autre compte Facebook. Connectez-vous comme d’habitude"],
  ])("social=%s says it in French", async (social, provider, text) => {
    const m = await openModal(`modal=login&social=${social}&social_provider=${provider}`, ["google", "facebook"]);
    expect(m.getByText(text, { exact: false })).toHaveAttribute("data-slot", "social-notice");
  });

  it("a cancel is said quietly (a status), a failure is an alert", async () => {
    const cancelled = await openModal("modal=login&social=cancelled&social_provider=google", ["google"]);
    const quiet = cancelled.getByRole("status");
    expect(quiet).toHaveTextContent("Connexion annulée.");
    expect(quiet).toHaveClass("text-ink-2");
    expect(cancelled.queryByRole("alert")).toBeNull();
  });

  it("a failure is an alert, in the danger colour", async () => {
    const failed = await openModal("modal=login&social=failed&social_provider=google", ["google"]);
    expect(failed.getByRole("alert")).toHaveClass("text-danger");
  });

  it("only social_provider is read: a page's own ?provider= is not a notice", async () => {
    const m = await openModal("modal=login&social=failed&provider=google", ["google"]);
    expect(m.queryByText(/n’a pas abouti/)).toBeNull();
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
    // The address is there: the page says so, not that none was given.
    expect(screen.getByText(/Facebook nous a donné cette adresse, sans que nous puissions la tenir pour vérifiée/)).toBeInTheDocument();
    expect(screen.queryByText(/ne nous a pas donné d’adresse/)).toBeNull();
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/auth/social/pending");
  });

  it("asks for an address and sends it; then says to open the link in this browser", async () => {
    answer(200, { provider: "facebook", email: null });
    answer(202);
    renderWithIntl(<CompleteEmail token="" provider="facebook" />);
    expect(screen.getByText(/Facebook ne nous a pas donné d’adresse email/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: " Paul@Example.com " } });
    fireEvent.click(screen.getByRole("button", { name: "Recevoir le lien" }));
    expect(await screen.findByText(/Ouvrez-le dans ce navigateur/)).toBeInTheDocument();
    expect(fetchMock.mock.calls[1]![0]).toBe("/api/v1/auth/social/email");
    expect(JSON.parse(fetchMock.mock.calls[1]![1]!.body as string)).toEqual({ email: "paul@example.com", locale: "fr" });
  });

  it("on /en the link is asked in English: the page's language goes in the body (review 12-02 round 1, P2-1)", async () => {
    answer(200, { provider: "facebook", email: null });
    answer(202);
    renderWithIntl(<CompleteEmail token="" provider="facebook" />, "en");
    const field = await screen.findByLabelText("Email");
    fireEvent.change(field, { target: { value: "paul@example.com" } });
    fireEvent.submit(field.closest("form")!);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(fetchMock.mock.calls[1]![1]!.body as string)).toEqual({ email: "paul@example.com", locale: "en" });
  });

  it("no sign-in waiting in this browser: says so on arrival, no form, a way back", async () => {
    answer(200, { provider: null, email: null });
    renderWithIntl(<CompleteEmail token="" provider="facebook" />);
    const title = await screen.findByRole("heading", { name: /Cette connexion n’est plus en attente/ });
    await waitFor(() => expect(title).toHaveFocus());
    expect(screen.getByText(/Elle a expiré \(30 minutes\) ou a été commencée dans un autre navigateur/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Email")).toBeNull();
    expect(screen.getByRole("link", { name: "Retour à la connexion" })).toHaveAttribute("href", "/login");
  });

  it("a sign-in that expires while the page is open: the same state after sending", async () => {
    answer(200, { provider: "facebook", email: null });
    answer(400, { error: { code: "SOCIAL_LINK_INVALID" } });
    renderWithIntl(<CompleteEmail token="" provider="facebook" />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "paul@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Recevoir le lien" }));
    expect(await screen.findByRole("heading", { name: /n’est plus en attente/ })).toBeInTheDocument();
    expect(screen.queryByLabelText("Email")).toBeNull();
  });

  it("too many links asked: says so under the field, the form stays", async () => {
    answer(200, { provider: "facebook", email: null });
    answer(429, { error: { code: "RATE_LIMITED" } });
    renderWithIntl(<CompleteEmail token="" provider="facebook" />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "paul@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Recevoir le lien" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Trop de demandes");
    expect(screen.getByRole("button", { name: "Recevoir le lien" })).toBeEnabled();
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

  it("an account already linked to another Facebook: says which, and how to sign in", async () => {
    renderWithIntl(<CompleteEmail token="tok" provider={null} />);
    answer(409, { error: { code: "SOCIAL_ALREADY_LINKED", details: { provider: "facebook" } } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmer mon adresse" }));
    expect(await screen.findByRole("heading", { name: /Compte déjà relié/ })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Ce compte Binah Shelf est déjà relié à un autre compte Facebook. Connectez-vous comme d’habitude : avec votre mot de passe, ou le service choisi à l’inscription.",
      ),
    ).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("a link from another browser is refused with a way back", async () => {
    renderWithIntl(<CompleteEmail token="tok" provider={null} />);
    answer(400, { error: { code: "SOCIAL_LINK_INVALID" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmer mon adresse" }));
    expect(await screen.findByText(/ouvert dans un autre navigateur/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Retour à la connexion" })).toHaveAttribute("href", "/login");
  });
});
