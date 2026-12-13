import { screen } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "./intl";

vi.mock("next/navigation", () => ({
  usePathname: () => "/stores",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/components/shell/client-messages", () => ({
  ClientMessages: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh: () => null }));
const admin = { id: "u1", name: "Aïcha Ngono", email: "a@example.com", role: "ADMIN", emailVerified: true };
vi.mock("@/lib/session", () => ({
  getSessionUser: async () => null,
  requireRole: async () => ({ kind: "ok", user: admin }),
}));

const { ReaderShell } = await import("@/components/shell/reader-shell");
const { SellerShell } = await import("@/components/shell/seller-shell");
// The « Idées » count the admin layout reads on the server (story 10-01).
vi.mock("@/lib/ideas-server", () => ({ readUnreadIdeaCount: async () => null }));

const { default: AdminLayout } = await import("@/app/[locale]/(admin)/admin/layout");
const { default: ConnexionLayout } = await import("@/app/[locale]/(connexion)/layout");
const { default: NotFound } = await import("@/app/[locale]/not-found");

/** Renders a role-gated layout with its async gate resolved first (as in role-gate.test.tsx). */
async function gated(Layout: (props: { children: ReactNode }) => ReactElement | Promise<ReactElement>) {
  const tree = (await Layout({ children: <p>page</p> })) as ReactElement<{ children: ReactNode }>;
  const gate = tree.type as (props: unknown) => Promise<ReactNode>;
  return <>{await gate(tree.props)}</>;
}

/**
 * docs/design/ui-rules.md, « Hauteur des pages »: every page is at least one screen tall, even
 * empty, and the footer never rises mid-screen. Each shell puts its bar and its `<main>` in a
 * column at least one screen tall (`svh`: never taller than the screen a phone shows with its
 * URL bar), and the main takes the free height. The pixels are checked in Chrome (390 and 1440 px).
 */
describe("every page fills at least one screen", () => {
  it.each([
    ["reader", async () => <ReaderShell><p>page</p></ReaderShell>],
    ["404", async () => <NotFound />],
    ["seller", async () => <SellerShell><p>page</p></SellerShell>],
    ["admin", () => gated(AdminLayout)],
    ["connexion", async () => ConnexionLayout({ children: <p>page</p> })],
  ])("the %s shell: main is flex-1 in a min-h-svh column", async (_, render) => {
    renderWithIntl(await render());
    const main = screen.getByRole("main");
    expect(main).toHaveClass("flex-1");
    expect(main.parentElement).toHaveClass("flex", "flex-col", "min-h-svh");
  });

  it("the reader's footer comes after that column, so it starts at the screen's foot at the earliest", () => {
    renderWithIntl(<ReaderShell><p>page</p></ReaderShell>);
    const column = screen.getByRole("main").parentElement!;
    expect(column).toContainElement(screen.getByRole("banner"));
    expect(column).not.toContainElement(screen.getByRole("contentinfo"));
  });
});
