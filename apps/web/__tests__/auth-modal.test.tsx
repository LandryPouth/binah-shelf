import { TERMS_VERSION } from "@binah/shared";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { setViewport } from "@binah/ui/test/viewport";
import english from "../messages/en.json";
import { renderWithIntl } from "./intl";

const push = vi.fn();
const replace = vi.fn();
const refresh = vi.fn();
let search = new URLSearchParams();
let pathname = "/books/les-impatientes";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace, refresh }),
  usePathname: () => pathname,
  useSearchParams: () => search,
}));

const { AuthModal } = await import("@/components/auth/auth-modal");

const fetchMock = vi.fn<typeof fetch>();
const answer = (status: number, body: unknown) =>
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

function openAt(query: string, path = "/books/les-impatientes", signedIn = false, locale: "fr" | "en" = "fr") {
  search = new URLSearchParams(query);
  pathname = path;
  return renderWithIntl(<AuthModal signedIn={signedIn} />, locale);
}

async function modal() {
  return within(await screen.findByRole("dialog"));
}

const termsBox = (m: ReturnType<typeof within>) => m.getByRole("checkbox", { name: /J’accepte les|I accept the/ });

function fillSignup(m: ReturnType<typeof within>, typed = "lecture8", accept = true) {
  fireEvent.change(m.getByLabelText("Prénom et nom"), { target: { value: " Aïcha Ngono " } });
  fireEvent.change(m.getByLabelText("Email"), { target: { value: " Aicha@Example.com " } });
  fireEvent.change(m.getByLabelText("Mot de passe"), { target: { value: typed } });
  if (accept) fireEvent.click(termsBox(m));
  fireEvent.click(m.getByRole("button", { name: "Créer mon compte" }));
}

describe("AuthModal", () => {
  beforeEach(() => {
    for (const fn of [push, replace, refresh, fetchMock]) fn.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    setViewport(1440);
  });

  it("stays closed without ?modal=login|signup", () => {
    openAt("q=amal");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens over the page as a dialog on desktop, a drawer on mobile", async () => {
    openAt("modal=login");
    const dialog = await screen.findByRole("dialog", { name: "Bon retour parmi les livres." });
    expect(dialog).toHaveAttribute("data-overlay-mode", "dialog");
    setViewport(390);
    openAt("modal=signup");
    const drawers = await screen.findAllByRole("dialog", { name: "Première fois sur l’étagère ?" });
    expect(drawers.at(-1)).toHaveAttribute("data-overlay-mode", "drawer");
  });

  it.each([1440, 390])("its form scrolls in a ScrollArea whose bar sits on the dialog's edge, not in its margin (story 01-07, %i px)", async (width) => {
    setViewport(width);
    openAt("modal=login");
    const dialog = await screen.findByRole("dialog", { name: "Bon retour parmi les livres." });
    const viewport = dialog.querySelector<HTMLElement>("[data-slot=scroll-area-viewport]")!;
    expect(viewport).toContainElement(within(dialog).getByLabelText("Email"));
    // No horizontal padding between the scroll root and the dialog's edge: the gutter is inside the viewport.
    const root = viewport.closest<HTMLElement>("[data-slot=overlay-body]")!;
    expect(root.parentElement).toBe(dialog);
    const horizontal = /(^|:)-?(p|px|pl|pr|mx|ml|mr)-/;
    expect(root.className.split(/\s+/).filter((c) => horizontal.test(c))).toEqual([]);
    // The Dialog's base `p-4` stays; Tailwind emits `px-*` after `p-*`, so `px-0` zeroes its sides.
    expect(dialog.className.split(/\s+/).filter((c) => horizontal.test(c) && !/^p-/.test(c))).toEqual(["px-0"]);
    expect(viewport).toHaveClass(width === 1440 ? "px-10" : "px-6");
  });

  it("« Ouvrir une boutique » of the sign-up leads to the steps of story 03-03 (board Connexion)", async () => {
    openAt("modal=signup");
    const dialog = await screen.findByRole("dialog", { name: "Première fois sur l’étagère ?" });
    expect(within(dialog).getByRole("link", { name: "Ouvrir une boutique" })).toHaveAttribute("href", "/sell/onboarding");
  });

  it("switches between sign in and sign up in place, keeping the page and its next", async () => {
    openAt("modal=login&next=%2Fcart");
    const m = await modal();
    expect(m.getByRole("link", { name: "Créer un compte" })).toHaveAttribute(
      "href",
      "/books/les-impatientes?modal=signup&next=%2Fcart",
    );
  });

  it("closing removes the modal and its next from the address, without a history entry", async () => {
    openAt("q=amal&modal=login&next=%2Fcart");
    fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });
    // Replaced, not pushed: Back after closing never reopens the modal.
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/books/les-impatientes?q=amal", { scroll: false }));
    expect(push).not.toHaveBeenCalled();
  });

  it("a 7-character password is refused under the field, in French, without calling the API", async () => {
    openAt("modal=signup");
    const m = await modal();
    fillSignup(m, "7lettre");
    const field = m.getByLabelText("Mot de passe");
    await waitFor(() => expect(field).toHaveAttribute("aria-invalid", "true"));
    expect(field).toHaveAccessibleDescription("8 caractères minimum.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("the server's rule is shown the same way when the server refuses", async () => {
    answer(400, { error: { code: "VALIDATION_FAILED", details: [{ field: "password", rules: ["isLength"] }] } });
    openAt("modal=signup");
    const m = await modal();
    fillSignup(m);
    await waitFor(() => expect(m.getByLabelText("Mot de passe")).toHaveAccessibleDescription("8 caractères minimum."));
  });

  it("signs up through the site's own origin, then stays on the page, signed in", async () => {
    answer(201, { id: "u", name: "Aïcha Ngono", email: "aicha@example.com", role: "READER", emailVerified: false });
    openAt("q=amal&modal=signup");
    fillSignup(await modal());
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/books/les-impatientes?q=amal", { scroll: false }));
    expect(refresh).toHaveBeenCalled();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/auth/register");
    expect(init?.credentials).toBe("same-origin");
    expect(JSON.parse(init?.body as string)).toEqual({ name: "Aïcha Ngono", email: "aicha@example.com", password: "lecture8", acceptTerms: true, termsVersion: TERMS_VERSION, locale: "fr" });
  });

  it("signing up on /en with a French browser records the account in English (the page's language, not the browser's)", async () => {
    vi.spyOn(navigator, "language", "get").mockReturnValue("fr-FR");
    vi.spyOn(navigator, "languages", "get").mockReturnValue(["fr-FR", "fr"]);
    answer(201, { id: "u", name: "Aïcha Ngono", email: "aicha@example.com", role: "READER", emailVerified: false, locale: "en" });
    openAt("modal=signup", "/books/les-impatientes", false, "en");
    fillSignup(await modal());
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init?.body as string).locale).toBe("en");
    vi.restoreAllMocks();
  });

  it("goes to next after signing in, but never off the site", async () => {
    answer(200, {});
    openAt("modal=login&next=%2Fcart");
    let m = await modal();
    fireEvent.change(m.getByLabelText("Email"), { target: { value: "aicha@example.com" } });
    fireEvent.change(m.getByLabelText("Mot de passe"), { target: { value: "lecture8" } });
    fireEvent.click(m.getByRole("button", { name: "Se connecter" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/cart", { scroll: false }));

    replace.mockReset();
    answer(200, {});
    openAt("modal=login&next=https%3A%2F%2Fevil.example", "/");
    m = within((await screen.findAllByRole("dialog")).at(-1)!);
    fireEvent.change(m.getByLabelText("Email"), { target: { value: "aicha@example.com" } });
    fireEvent.change(m.getByLabelText("Mot de passe"), { target: { value: "lecture8" } });
    fireEvent.click(m.getByRole("button", { name: "Se connecter" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/", { scroll: false }));
  });

  it("a reader already signed in never sees it: an old ?modal=login link sends them on", async () => {
    openAt("modal=login&next=%2Fcart", "/", true);
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/cart", { scroll: false }));
    replace.mockReset();
    openAt("modal=signup&q=amal", "/search", true);
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/search?q=amal", { scroll: false }));
  });

  it("wrong credentials and the rate limit read in French", async () => {
    answer(401, { error: { code: "INVALID_CREDENTIALS" } });
    openAt("modal=login");
    const m = await modal();
    fireEvent.change(m.getByLabelText("Email"), { target: { value: "aicha@example.com" } });
    fireEvent.change(m.getByLabelText("Mot de passe"), { target: { value: "mauvais" } });
    fireEvent.click(m.getByRole("button", { name: "Se connecter" }));
    expect(await m.findByRole("alert")).toHaveTextContent("Email ou mot de passe incorrect.");
    expect(replace).not.toHaveBeenCalled();

    answer(429, { error: { code: "RATE_LIMITED" } });
    fireEvent.click(m.getByRole("button", { name: "Se connecter" }));
    await waitFor(() => expect(m.getByRole("alert")).toHaveTextContent("Trop d’essais. Réessayez dans une minute."));
  });

  it("on /en, wrong credentials read in English, never the API's French message (story 12-02, criterion 1)", async () => {
    answer(401, { error: { code: "INVALID_CREDENTIALS", message: "Email ou mot de passe incorrect." } });
    search = new URLSearchParams("modal=login");
    pathname = "/books/les-impatientes";
    render(
      <NextIntlClientProvider locale="en" messages={english}>
        <AuthModal signedIn={false} />
      </NextIntlClientProvider>,
    );
    const m = await modal();
    fireEvent.change(m.getByLabelText("Email"), { target: { value: "aicha@example.com" } });
    fireEvent.change(m.getByLabelText("Password"), { target: { value: "wrong" } });
    fireEvent.click(m.getByRole("button", { name: "Sign in" }));
    expect(await m.findByRole("alert")).toHaveTextContent("Wrong email or password.");
    expect(m.getByRole("alert")).not.toHaveTextContent("incorrect");
  });

  it("an email already used is named under the email field", async () => {
    answer(409, { error: { code: "EMAIL_TAKEN" } });
    openAt("modal=signup");
    const m = await modal();
    fillSignup(m);
    await waitFor(() => expect(m.getByLabelText("Email")).toHaveAccessibleDescription("Un compte existe déjà avec cet email."));
  });

  it("without the box ticked, sign-up is refused under the box, without calling the API (story 13-03)", async () => {
    openAt("modal=signup");
    const m = await modal();
    fillSignup(m, "lecture8", false);
    await waitFor(() => expect(termsBox(m)).toHaveAttribute("aria-invalid", "true"));
    expect(termsBox(m)).toHaveAccessibleDescription("Cochez la case pour créer votre compte.");
    expect(termsBox(m)).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(termsBox(m));
    expect(termsBox(m)).not.toHaveAttribute("aria-invalid");
  });

  it("the server's TERMS_REQUIRED is said at the box too (story 13-03)", async () => {
    answer(400, { error: { code: "TERMS_REQUIRED" } });
    openAt("modal=signup");
    const m = await modal();
    fillSignup(m);
    await waitFor(() => expect(termsBox(m)).toHaveAccessibleDescription("Cochez la case pour créer votre compte."));
  });

  it("409 TERMS_VERSION_CHANGED (the terms changed since this page was loaded): the form says to reload (story 13-03)", async () => {
    answer(409, { error: { code: "TERMS_VERSION_CHANGED" } });
    openAt("modal=signup");
    const m = await modal();
    fillSignup(m);
    expect(await m.findByText("Les conditions ont changé. Rechargez la page pour lire la nouvelle version.")).toBeInTheDocument();
  });

  it("the box links the two texts in a new tab, and the sign-in form has no box (story 13-03)", async () => {
    openAt("modal=signup");
    const m = await modal();
    const terms = m.getByRole("link", { name: "conditions d’utilisation" });
    const privacy = m.getByRole("link", { name: "politique de confidentialité" });
    expect([terms.getAttribute("href"), privacy.getAttribute("href")]).toEqual(["/legal/terms", "/legal/privacy"]);
    expect([terms.getAttribute("target"), privacy.getAttribute("target")]).toEqual(["_blank", "_blank"]);
  });

  it("the sign-in form asks for no acceptance (story 13-03)", async () => {
    openAt("modal=login");
    expect((await modal()).queryByRole("checkbox")).toBeNull();
  });

  it("the password can be shown and hidden", async () => {
    openAt("modal=login");
    const m = await modal();
    fireEvent.click(m.getByRole("button", { name: "Afficher le mot de passe" }));
    expect(m.getByLabelText("Mot de passe")).toHaveAttribute("type", "text");
    expect(m.getByRole("button", { name: "Masquer le mot de passe" })).toHaveAttribute("aria-pressed", "true");
  });
});
