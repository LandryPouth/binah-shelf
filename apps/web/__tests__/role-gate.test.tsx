import { screen } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "./intl";

vi.mock("next/navigation", () => ({
  usePathname: () => "/seller",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/components/shell/client-messages", () => ({
  ClientMessages: ({ children }: { children: ReactNode }) => children,
}));
const SessionRefresh = vi.fn<(props: { next?: string }) => null>(() => null);
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh }));

type Access = { kind: string; user?: unknown; next?: string };
const requireRole = vi.fn<(section: string, roles: readonly string[]) => Promise<Access>>();
vi.mock("@/lib/session", () => ({ requireRole: (s: string, r: readonly string[]) => requireRole(s, r) }));
// The « Colis » count the seller layout reads on the server (story 07-06).
const readParcelCount = vi.fn(async () => 3);
vi.mock("@/lib/seller-orders-server", () => ({ readParcelCount: () => readParcelCount() }));
// The « Idées » count the admin layout reads on the server (story 10-01).
const readUnreadIdeaCount = vi.fn(async (): Promise<number | null> => 2);
vi.mock("@/lib/ideas-server", () => ({ readUnreadIdeaCount: () => readUnreadIdeaCount() }));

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

describe("seller and admin layouts gate by role on the server", () => {
  beforeEach(() => {
    requireRole.mockReset();
    SessionRefresh.mockClear();
  });

  it("the seller layout asks for SELLER or ADMIN on /seller; the admin layout for ADMIN on /admin", async () => {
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
    const admin = (await AdminLayout({ children: <p /> })) as ReactElement<{ section: string; roles: string[]; children: (user: unknown) => ReactElement<{ unreadIdeas: number | null }> }>;
    expect(admin.type).toBe(RoleSection);
    expect(admin.props).toMatchObject({ section: "/admin", roles: ["ADMIN"], space: "admin" });
    // The « Idées » tab's unread count, read once by the layout (story 10-01).
    expect(admin.props.children(as("ADMIN")).props.unreadIdeas).toBe(2);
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

  it("a seller on /admin sees « réservé à l’équipe Binah Shelf »", async () => {
    requireRole.mockResolvedValue({ kind: "forbidden", user: as("SELLER") });
    await renderLayout(AdminLayout);
    expect(screen.getByRole("heading", { level: 1, name: "Cet espace est réservé à l’équipe Binah Shelf." })).toBeInTheDocument();
    expect(screen.queryByText("page du vendeur")).not.toBeInTheDocument();
  });

  it("a reader on /admin sees « réservé à l’équipe Binah Shelf », without the desk bar", async () => {
    requireRole.mockResolvedValue({ kind: "forbidden", user: as("READER") });
    await renderLayout(AdminLayout);
    expect(screen.getByRole("heading", { level: 1, name: "Cet espace est réservé à l’équipe Binah Shelf." })).toBeInTheDocument();
    expect(screen.queryByText("Guichet")).not.toBeInTheDocument();
    // No admin can grant a role from the app: the way in is the technical team (the CLI).
    expect(
      screen.getByText(/demandez à l’équipe technique de Binah Shelf de vous l’ouvrir/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/administrateur/)).not.toBeInTheDocument();
    expect(screen.queryByText(/arrive bientôt/)).not.toBeInTheDocument();
    expect(screen.queryByText("page du vendeur")).not.toBeInTheDocument();
  });

  it("an admin enters the desk: its bar and the page, no « réservé » state", async () => {
    requireRole.mockResolvedValue({ kind: "allowed", user: as("ADMIN") });
    await renderLayout(AdminLayout);
    expect(screen.getByText("Guichet")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("page du vendeur");
    expect(screen.queryByText(/réservé/)).not.toBeInTheDocument();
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
