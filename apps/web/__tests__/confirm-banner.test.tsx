import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "./intl";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/components/shell/client-messages", () => ({
  ClientMessages: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh: () => null }));
const getSessionUser = vi.fn<() => Promise<unknown>>();
vi.mock("@/lib/session", () => ({ getSessionUser: () => getSessionUser(), requireRole: vi.fn() }));
// The reader layout also reads the bag's count (story 07-02): no request scope here.
vi.mock("@/lib/cart-count-server", () => ({ readCartCount: async () => 0 }));

const { ReaderShell } = await import("@/components/shell/reader-shell");
const { SellerShell } = await import("@/components/shell/seller-shell");
const { SpaceForbidden } = await import("@/components/auth/role-section");
const { default: ReaderLayout } = await import("@/app/[locale]/(reader)/layout");
const { default: ConnexionLayout } = await import("@/app/[locale]/(connexion)/layout");

const fetchMock = vi.fn<typeof fetch>();
const user = { name: "Aïcha Ngono" };
const notice = () => screen.queryByRole("status", { name: "Confirmez votre adresse email" });
const account = (emailVerified: boolean, role = "READER") => ({
  id: "u1",
  name: "Aïcha Ngono",
  email: "a@example.com",
  role,
  emailVerified,
});

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  sessionStorage.clear();
});

describe("the « Confirmez votre adresse email » reminder", () => {
  it("shows while the address is unconfirmed, and is gone once it is", () => {
    const unconfirmed = renderWithIntl(
      <ReaderShell user={user} emailUnconfirmed>
        <p>page</p>
      </ReaderShell>,
    );
    expect(notice()).toBeInTheDocument();
    unconfirmed.unmount();
    // After the link: the layout reads `emailVerified: true` from /v1/auth/me.
    renderWithIntl(
      <ReaderShell user={user} emailUnconfirmed={false}>
        <p>page</p>
      </ReaderShell>,
    );
    expect(notice()).toBeNull();
  });

  it("is never shown signed out", () => {
    renderWithIntl(
      <ReaderShell emailUnconfirmed>
        <p>page</p>
      </ReaderShell>,
    );
    expect(notice()).toBeNull();
  });

  it("« Renvoyer le lien » asks the API for a new link, then says it is sent", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 202 }));
    renderWithIntl(
      <ReaderShell user={user} emailUnconfirmed>
        <p>page</p>
      </ReaderShell>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Renvoyer le lien" }));
    expect(await screen.findByText("Lien envoyé. Regardez votre boîte mail.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/auth/email/send-confirmation",
      expect.objectContaining({ method: "POST", credentials: "same-origin" }),
    );
    expect(screen.queryByRole("button", { name: "Renvoyer le lien" })).toBeNull();
    // The focused button is gone: focus moves to the close button of the same reminder.
    // The focus moves in an effect after the « sent » render: wait for it rather than race it.
    await waitFor(() => expect(screen.getByRole("button", { name: "Masquer le rappel" })).toHaveFocus());
  });

  it("is the quiet pill of the shell (board Etats), like the offline one", () => {
    renderWithIntl(
      <ReaderShell user={user} emailUnconfirmed>
        <p>page</p>
      </ReaderShell>,
    );
    expect(notice()).toHaveClass("rounded-full", "glass-dark");
  });

  it("can be dismissed for the session", () => {
    const shell = (
      <ReaderShell user={user} emailUnconfirmed>
        <p>page</p>
      </ReaderShell>
    );
    const first = renderWithIntl(shell);
    fireEvent.click(screen.getByRole("button", { name: "Masquer le rappel" }));
    expect(notice()).toBeNull();
    // Focus does not fall to the body: it goes to the page.
    expect(document.getElementById("contenu")).toHaveFocus();
    first.unmount();
    // The next page of this browser session.
    renderWithIntl(shell);
    expect(notice()).toBeNull();
  });
});

describe("the reminder in every signed-in frame", () => {
  it("the reader layout shows it from /v1/auth/me: unconfirmed yes, confirmed no", async () => {
    getSessionUser.mockResolvedValueOnce(account(false));
    const unconfirmed = renderWithIntl(await ReaderLayout({ children: <p>page</p> }));
    expect(notice()).toBeInTheDocument();
    unconfirmed.unmount();
    getSessionUser.mockResolvedValueOnce(account(true));
    renderWithIntl(await ReaderLayout({ children: <p>page</p> }));
    expect(notice()).toBeNull();
    expect(screen.getByText("page")).toBeInTheDocument();
  });

  it("the seller frame shows it too", () => {
    const shown = renderWithIntl(
      <SellerShell emailUnconfirmed>
        <p>stock</p>
      </SellerShell>,
    );
    expect(notice()).toBeInTheDocument();
    shown.unmount();
    renderWithIntl(
      <SellerShell emailUnconfirmed={false}>
        <p>stock</p>
      </SellerShell>,
    );
    expect(notice()).toBeNull();
  });

  // The guichet answers its 404 instead (story 10-07); the seller space still says « réservé ».
  it("an admin whose address is unconfirmed sees it on the seller space's « réservé » state, the way back in", () => {
    renderWithIntl(<SpaceForbidden space="seller" user={account(false, "ADMIN") as never} />);
    expect(screen.getByRole("heading", { level: 1, name: "Cet espace est réservé aux libraires." })).toBeInTheDocument();
    expect(notice()).toBeInTheDocument();
  });
});

describe("the pages an emailed link opens", () => {
  it("are full pages of the Connexion board, outside the reader shell, with a way home", async () => {
    getSessionUser.mockResolvedValueOnce(null);
    const out = renderWithIntl(await ConnexionLayout({ children: <p>formulaire</p> }));
    expect(screen.getByRole("main")).toHaveTextContent("formulaire");
    expect(screen.getByRole("link", { name: "Continuer sans compte" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Binah Shelf, accueil" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("navigation", { name: "Principale" })).toBeNull();
    out.unmount();
    getSessionUser.mockResolvedValueOnce(account(false));
    renderWithIntl(await ConnexionLayout({ children: <p>formulaire</p> }));
    expect(screen.getByRole("link", { name: "Retour à l’accueil" })).toHaveAttribute("href", "/");
  });
});
