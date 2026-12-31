import { TERMS_VERSION } from "@binah/shared";
import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "../messages/en.json";
import fr from "../messages/fr.json";
import { CLIENT_NAMESPACES, pickMessages } from "@/lib/client-messages";

/** Story 13-03: the blocking acceptance step of an account that has not accepted the current terms. */
const push = vi.fn();
const replace = vi.fn();
const refresh = vi.fn();
let pathname = "/account";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace, refresh, prefetch: vi.fn() }),
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(),
}));

const { TermsGate } = await import("@/components/legal/terms-gate");

const fetchMock = vi.fn<typeof fetch>();
const answer = (status: number, body: unknown = null) =>
  fetchMock.mockResolvedValueOnce(new Response(body === null ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

/** Only what the browser really receives: the root segment's messages. */
function gate(needsTerms: boolean, locale: "fr" | "en" = "fr") {
  return (
    <NextIntlClientProvider locale={locale} messages={pickMessages(locale === "fr" ? fr : en, CLIENT_NAMESPACES.root)}>
      <TermsGate needsTerms={needsTerms}>
        <p>Le contenu de la page</p>
      </TermsGate>
    </NextIntlClientProvider>
  );
}

const step = () => screen.findByRole("dialog", { name: "Avant de continuer" });
const box = (dialog: HTMLElement) => within(dialog).getByRole("checkbox");
const accept = (dialog: HTMLElement) => within(dialog).getByRole("button", { name: "Accepter et continuer" });

beforeEach(() => {
  for (const fn of [push, replace, refresh, fetchMock]) fn.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  pathname = "/account";
  setViewport(1440);
});

describe("the acceptance step", () => {
  it("shows nothing to an account that has accepted, or signed out", () => {
    render(gate(false));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Le contenu de la page")).toBeInTheDocument();
  });

  it("on a private page: the step only, without the page, and Escape does not close it", async () => {
    render(gate(true));
    const dialog = await step();
    expect(dialog).toHaveAttribute("data-overlay-mode", "dialog");
    expect(screen.queryByText("Le contenu de la page")).toBeNull();
    expect(within(dialog).queryByRole("button", { name: "Continuer à lire sans accepter" })).toBeNull();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "Avant de continuer" })).toBeInTheDocument();
  });

  it("on a phone it is a full-height drawer that cannot be dragged or closed", async () => {
    setViewport(390);
    render(gate(true));
    const drawer = await step();
    expect(drawer).toHaveAttribute("data-overlay-mode", "drawer");
    expect(drawer).toHaveClass("data-[vaul-drawer-direction=bottom]:h-dvh");
    expect(within(drawer).queryByRole("button", { name: "Fermer" })).toBeNull();
    fireEvent.keyDown(drawer, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "Avant de continuer" })).toBeInTheDocument();
  });

  it("links both texts in a new tab, so the step stays", async () => {
    render(gate(true));
    const dialog = await step();
    const terms = within(dialog).getByRole("link", { name: "conditions d’utilisation" });
    const privacy = within(dialog).getByRole("link", { name: "politique de confidentialité" });
    expect(terms).toHaveAttribute("href", "/legal/terms");
    expect(privacy).toHaveAttribute("href", "/legal/privacy");
    expect([terms, privacy].map((link) => link.getAttribute("target"))).toEqual(["_blank", "_blank"]);
  });

  it("without the box ticked, nothing is sent and the box says why", async () => {
    render(gate(true));
    const dialog = await step();
    fireEvent.click(accept(dialog));
    expect(box(dialog)).toHaveAttribute("aria-invalid", "true");
    expect(box(dialog)).toHaveAccessibleDescription("Cochez la case pour continuer.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ticked, it sends the acceptance and reads the page again; accepted, the step goes", async () => {
    answer(204);
    const view = render(gate(true));
    const dialog = await step();
    fireEvent.click(box(dialog));
    fireEvent.click(accept(dialog));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/me/terms");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual({ acceptTerms: true, termsVersion: TERMS_VERSION });
    view.rerender(gate(false));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Le contenu de la page")).toBeInTheDocument();
  });

  it("says when the acceptance was not saved, and stays", async () => {
    answer(500, { error: { code: "INTERNAL" } });
    render(gate(true));
    const dialog = await step();
    fireEvent.click(box(dialog));
    fireEvent.click(accept(dialog));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Votre accord n’a pas été enregistré. Réessayez.");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("« Se déconnecter » ends the session and leaves for the home page", async () => {
    answer(204);
    render(gate(true));
    const dialog = await step();
    fireEvent.click(within(dialog).getByRole("button", { name: "Se déconnecter" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/auth/logout");
    expect(refresh).toHaveBeenCalled();
  });

  it("a public page stays readable: « Continuer à lire » puts the step away, a private page asks again", async () => {
    pathname = "/books/les-impatientes";
    const view = render(gate(true));
    const dialog = await step();
    expect(screen.getByText("Le contenu de la page")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Continuer à lire sans accepter" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    pathname = "/cart";
    view.rerender(gate(true));
    await step();
    expect(screen.queryByText("Le contenu de la page")).toBeNull();
  });

  it.each(["/account", "/cart", "/checkout", "/orders/BNH-1", "/shelf", "/seller/books", "/admin", "/sell/onboarding"])(
    "%s is private: its page is not shown",
    async (path) => {
      pathname = path;
      render(gate(true));
      await step();
      expect(screen.queryByText("Le contenu de la page")).toBeNull();
    },
  );

  it.each(["/", "/search", "/requests", "/stores/feuillets", "/sell", "/help", "/sellers"])("%s is public: its page is shown", async (path) => {
    pathname = path;
    render(gate(true));
    await step();
    expect(screen.getByText("Le contenu de la page")).toBeInTheDocument();
  });

  it("never covers the texts it asks to accept", () => {
    pathname = "/legal/terms";
    render(gate(true));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Le contenu de la page")).toBeInTheDocument();
  });

  it("speaks English on an English page", async () => {
    pathname = "/en/account";
    render(gate(true, "en"));
    const dialog = await screen.findByRole("dialog", { name: "Before you continue" });
    expect(within(dialog).getByRole("button", { name: "Accept and continue" })).toBeInTheDocument();
  });
});
