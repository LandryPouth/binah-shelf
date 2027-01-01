import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

const notFound = vi.fn(() => {
  throw new Error("NEXT_HTTP_ERROR_FALLBACK;404");
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/nope",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: vi.fn() }),
  notFound: () => notFound(),
}));

const captureException = vi.fn();
vi.mock("@sentry/nextjs", () => ({ captureException: (error: unknown) => captureException(error) }));

// The guichet's silent renewal on the 404 (story 10-07, review 1), proven in admin-session-renewal.test.tsx.
const adminSessionRenewable = vi.fn(async () => false);
vi.mock("@/lib/session", () => ({ adminSessionRenewable: () => adminSessionRenewable() }));
const AdminSessionRenewal = vi.fn(() => null);
vi.mock("@/components/auth/admin-session-renewal", () => ({ AdminSessionRenewal: () => AdminSessionRenewal() }));

const { default: NotFound } = await import("@/app/[locale]/not-found");
const { ErrorScreen } = await import("@/components/shell/error-screen");
const { OfflineNotice } = await import("@/components/shell/offline-notice");
const { PLACEHOLDER_PAGES, PlaceholderPage } = await import("@/components/shell/placeholder-page");

describe("states", () => {
  // The 404 status of an unknown URL is Next's; checked with curl on `next dev` (tasks.md Result).
  it("not found state", async () => {
    renderWithIntl(await NotFound());
    expect(screen.getByRole("heading", { level: 1, name: "Cette page a été rangée ailleurs." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Retour à l’accueil" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Chercher un livre" })).toHaveAttribute("href", "/search");
    // Inside the reader's frame, like every board of `Etats`.
    expect(screen.getByRole("navigation", { name: "Principale" })).toBeInTheDocument();
  });

  it("« Chercher un livre » on the 404 opens the search panel, its field focused", async () => {
    renderWithIntl(await NotFound());
    fireEvent.click(screen.getByRole("link", { name: "Chercher un livre" }));
    const panel = await screen.findByRole("dialog", { name: "Rechercher" });
    await waitFor(() => expect(within(panel).getByRole("combobox", { name: "Rechercher un livre, un auteur, un ISBN" })).toHaveFocus());
  });

  it("the 404 renews a guichet session only when the gate says it may help, and draws the same 404 (story 10-07)", async () => {
    adminSessionRenewable.mockResolvedValueOnce(false);
    const plain = renderWithIntl(await NotFound());
    expect(AdminSessionRenewal).not.toHaveBeenCalled();
    plain.unmount();
    adminSessionRenewable.mockResolvedValueOnce(true);
    renderWithIntl(await NotFound());
    expect(AdminSessionRenewal).toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 1, name: "Cette page a été rangée ailleurs." })).toBeInTheDocument();
  });

  it("error boundary shows retry", () => {
    const reset = vi.fn();
    renderWithIntl(<ErrorScreen error={Object.assign(new Error("boom"), { digest: "7f3a" })} reset={reset} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Quelque chose a coincé de notre côté.");
    expect(screen.getByText("réf. 7f3a")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(reset).toHaveBeenCalledOnce();
  });

  it("a segment's error boundary reports the error (the scrubber drops its message)", () => {
    captureException.mockClear();
    const error = new Error("boom");
    renderWithIntl(<ErrorScreen error={error} reset={() => {}} />);
    expect(captureException).toHaveBeenCalledWith(error);
  });

  it("the error state never shows the error message", () => {
    renderWithIntl(<ErrorScreen error={new Error("database password=hunter2")} reset={() => {}} />);
    expect(screen.getByRole("alert")).not.toHaveTextContent("hunter2");
    expect(screen.queryByText(/réf\./)).not.toBeInTheDocument();
  });

  it.each(PLACEHOLDER_PAGES)("placeholder %s names its future content in French", async (page) => {
    const copy = (messages.pages as Record<string, { label: string; title: string; description: string }>)[page];
    expect(copy?.description).toMatch(/^Ici : /);
    renderWithIntl(<PlaceholderPage page={page} />);
    expect(screen.getByRole("heading", { level: 1, name: copy!.title })).toBeInTheDocument();
    expect(screen.getByText(copy!.description)).toBeInTheDocument();
    expect(screen.getByText(copy!.label)).toBeInTheDocument();
  });

  it("offline notice appears while the network is gone, and leaves when it returns", () => {
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    renderWithIntl(<OfflineNotice />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    act(() => {
      onLine.mockReturnValue(false);
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByRole("status")).toHaveTextContent("Pas de connexion.");
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
    act(() => {
      onLine.mockReturnValue(true);
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    onLine.mockRestore();
  });
});
