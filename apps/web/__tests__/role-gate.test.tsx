import { screen } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "./intl";

const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/seller",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
  notFound: () => notFound(),
}));
vi.mock("@/components/shell/client-messages", () => ({
  ClientMessages: ({ children }: { children: ReactNode }) => children,
}));
const SessionRefresh = vi.fn<(props: { next?: string; hidden?: boolean }) => null>(() => null);
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh }));
// The code screen (story 10-07), proven in second-factor-gate.test.tsx: here, only where it shows.
const SecondFactorGate = vi.fn<(props: { enrolled: boolean }) => ReactElement>(({ enrolled }) => <p>écran du code {String(enrolled)}</p>);
vi.mock("@/components/admin/second-factor-gate", () => ({ SecondFactorGate }));

type Access = { kind: string; user?: unknown; next?: string };
const requireRole = vi.fn<(section: string, roles: readonly string[]) => Promise<Access>>();
type AdminAccess = { kind: string; user?: unknown; next?: string; enrolled?: boolean };
const requireAdmin = vi.fn<(section: string) => Promise<AdminAccess>>();
vi.mock("@/lib/session", () => ({
  requireRole: (s: string, r: readonly string[]) => requireRole(s, r),
  requireAdmin: (s: string) => requireAdmin(s),
}));
// The « Colis » count the seller layout reads on the server (story 07-06).
const readParcelCount = vi.fn(async () => 3);
vi.mock("@/lib/seller-orders-server", () => ({ readParcelCount: () => readParcelCount() }));
// The « Idées » count the admin layout reads on the server (story 10-01).
const readUnreadIdeaCount = vi.fn(async (): Promise<number | null> => 2);
vi.mock("@/lib/ideas-server", () => ({ readUnreadIdeaCount: () => readUnreadIdeaCount() }));
// The terms are accepted (terms-private-pages.test.tsx covers the pages that wait for it).
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

const { RoleSection } = await import("@/components/auth/role-section");
const { SellerShell } = await import("@/components/shell/seller-shell");
const { default: SellerLayout } = await import("@/app/[locale]/(seller)/seller/layout");
const { default: AdminLayout } = await import("@/app/[locale]/(admin)/admin/layout");

const as = (role: string) => ({ id: "u1", name: "Aïcha Ngono", email: "a@b.c", role, emailVerified: true });

/**
 * Renders a layout with its async gate resolved first. This models the layout only:
 * Next renders the page segment apart from it, so these tests prove what the layout
 * shows, not that a page under a refused layout never runs (see RULES.md).
 */
async function renderLayout(Layout: (props: { children: ReactNode }) => ReactElement | Promise<ReactElement>) {
  const tree = (await Layout({ children: <p>page du vendeur</p> })) as ReactElement<{ children: ReactNode }>;
  const gate = tree.type as (props: unknown) => Promise<ReactNode>;
  return renderWithIntl(<>{await gate(tree.props)}</>);
}

describe("the seller layout gates by role on the server", () => {
  beforeEach(() => {
    requireRole.mockReset();
    SessionRefresh.mockClear();
  });

  it("the seller layout asks for SELLER or ADMIN on /seller", async () => {
    const seller = (await SellerLayout({ children: <p /> })) as ReactElement<{
      section: string;
      roles: string[];
      children: (user: ReturnType<typeof as>) => ReactElement<{ emailUnconfirmed: boolean; parcels: number }>;
    }>;
    expect(seller.type).toBe(RoleSection);
    expect(seller.props).toMatchObject({ section: "/seller", roles: ["SELLER", "ADMIN"], space: "seller" });
    const shell = seller.props.children(as("SELLER"));
    expect(shell.type).toBe(SellerShell);
    expect(shell.props.emailUnconfirmed).toBe(false);
    // The live « Colis » count, read once by the layout (story 07-06).
    expect(shell.props.parcels).toBe(3);
    expect(seller.props.children({ ...as("SELLER"), emailVerified: false }).props.emailUnconfirmed).toBe(true);
  });

  it("a reader on /seller sees the full-height « réservé aux libraires » state, without the seller navigation", async () => {
    requireRole.mockResolvedValue({ kind: "forbidden", user: as("READER") });
    await renderLayout(SellerLayout);
    expect(screen.getByRole("heading", { level: 1, name: "Cet espace est réservé aux libraires." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Retour à l’accueil" })).toHaveAttribute("href", "/");
    expect(document.querySelector("[data-page-state]")).not.toBeNull();
    expect(screen.queryByRole("navigation", { name: "Espace vendeur" })).not.toBeInTheDocument();
    expect(screen.queryByText("page du vendeur")).not.toBeInTheDocument();
    // The sell links lead here until epic 03: the state says the shop sign-up is coming.
    expect(screen.getByText(/L’ouverture des boutiques en ligne arrive bientôt\./)).toBeInTheDocument();
    // The reader keeps their own frame: the reader bar, signed in.
    expect(screen.getByRole("navigation", { name: "Principale" })).toBeInTheDocument();
  });

  it("a seller enters: the seller navigation and the page, no « réservé » state", async () => {
    requireRole.mockResolvedValue({ kind: "allowed", user: as("SELLER") });
    await renderLayout(SellerLayout);
    expect(screen.getByRole("navigation", { name: "Espace vendeur" })).toBeInTheDocument();
    expect(screen.getByText("page du vendeur")).toBeInTheDocument();
    // Story 07-06: « Colis » shows the orders to accept and to prepare, in the top bar and the tab bar.
    expect(screen.getAllByRole("link", { name: /Colis.*3/ })).toHaveLength(2);
    expect(screen.queryByText("Cet espace est réservé aux libraires.")).not.toBeInTheDocument();
  });

  it("signed out with a session to renew: a quiet refresh back to the same page, the layout shows nothing of the space", async () => {
    requireRole.mockResolvedValue({ kind: "refresh", next: "/seller/stock" });
    await renderLayout(SellerLayout);
    expect(SessionRefresh).toHaveBeenCalledWith({ next: "/seller/stock" }, undefined);
    expect(screen.queryByText("page du vendeur")).not.toBeInTheDocument();
  });
});

/** The admin layout's tree, rendered as Next would (it is a plain async component). */
async function renderAdmin(page = <p>page du guichet</p>) {
  return renderWithIntl((await AdminLayout({ children: page })) as ReactElement);
}

describe("the guichet hides behind the site's 404 and asks the second factor (story 10-07)", () => {
  beforeEach(() => {
    requireAdmin.mockReset();
    notFound.mockClear();
    SessionRefresh.mockClear();
    SecondFactorGate.mockClear();
    readUnreadIdeaCount.mockClear();
  });

  it("anyone but a confirmed admin, signed out included, gets the site's 404: no « réservé », no login, nothing of the guichet read", async () => {
    requireAdmin.mockResolvedValue({ kind: "hidden" });
    await expect(AdminLayout({ children: <p>page du guichet</p> })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(requireAdmin).toHaveBeenCalledWith("/admin");
    expect(notFound).toHaveBeenCalledTimes(1);
    expect(readUnreadIdeaCount).not.toHaveBeenCalled();
    expect(SessionRefresh).not.toHaveBeenCalled();
  });

  it("signed out with a session to renew is hidden too: the 404 with its status, no quiet refresh in the layout (review 1)", async () => {
    // requireAdmin answers `hidden` then (session.test.ts); the renewal lives in the site's 404 page.
    requireAdmin.mockResolvedValue({ kind: "hidden" });
    await expect(AdminLayout({ children: <p>page du guichet</p> })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(SessionRefresh).not.toHaveBeenCalled();
    expect(readUnreadIdeaCount).not.toHaveBeenCalled();
  });

  it("an admin without the second factor: the code screen in the guichet's frame, no menu, no page, nothing of the guichet read", async () => {
    requireAdmin.mockResolvedValue({ kind: "secondFactor", user: as("ADMIN"), enrolled: true });
    await renderAdmin();
    expect(screen.getByText("écran du code true")).toBeInTheDocument();
    expect(screen.getByText("Guichet")).toBeInTheDocument();
    expect(screen.getByText("Aïcha Ngono")).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByText("page du guichet")).not.toBeInTheDocument();
    expect(readUnreadIdeaCount).not.toHaveBeenCalled();
  });

  it("the first time (no app set up), the same screen in setup mode", async () => {
    requireAdmin.mockResolvedValue({ kind: "secondFactor", user: as("ADMIN"), enrolled: false });
    await renderAdmin();
    expect(screen.getByText("écran du code false")).toBeInTheDocument();
  });

  it("an admin whose session holds the second factor enters the desk: its bar, its menu with the unread ideas, and the page", async () => {
    requireAdmin.mockResolvedValue({ kind: "allowed", user: as("ADMIN") });
    await renderAdmin();
    expect(screen.getByText("Guichet")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("page du guichet");
    expect(screen.getAllByRole("navigation").length).toBeGreaterThan(0);
    // The « Idées » tab's unread count, read once by the layout (story 10-01).
    expect(readUnreadIdeaCount).toHaveBeenCalledTimes(1);
    expect(SecondFactorGate).not.toHaveBeenCalled();
    expect(screen.queryByText(/réservé/)).not.toBeInTheDocument();
  });
});
