import { screen, within } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "./intl";

const pathname = vi.fn(() => "/admin");
let search = new URLSearchParams();
vi.mock("next/navigation", () => ({
  usePathname: () => pathname(),
  useSearchParams: () => search,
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
  // The second factor given (story 10-07): the desk itself.
  requireAdmin: async () => ({ kind: "allowed", user: admin }),
}));

// The « Idées » count the admin layout reads on the server (story 10-01).
vi.mock("@/lib/ideas-server", () => ({ readUnreadIdeaCount: async () => null }));

const { default: AdminLayout } = await import("@/app/[locale]/(admin)/admin/layout");

/** The admin layout, its async gate (`requireAdmin`) resolved by the layout itself (story 10-07). */
async function renderDesk(path = "/admin", query = "") {
  pathname.mockReturnValue(path);
  search = new URLSearchParams(query);
  return renderWithIntl((await AdminLayout({ children: <p>page</p> })) as ReactElement);
}

const LINKS = ["À traiter", "Boutiques", "Idées", "Traduction"];

// The 1101 px switch itself is CSS: measured in a browser at 390, 901, 918, 1024, 1101 and 1440 px, in French
// and in English. Story 08-12, review P3-1: the nine tabs do not fit the bar below that (ten with story 08-16’s « Argent »).
describe("admin desk menu", () => {
  beforeEach(() => pathname.mockReset());

  it("the bar's menu shows from 1101 px, one line a tab", async () => {
    await renderDesk();
    const menu = within(screen.getByRole("banner")).getByRole("navigation", { name: "Guichet, rubriques" });
    expect(menu).toHaveClass("hidden", "min-[1101px]:flex");
    for (const link of within(menu).getAllByRole("link")) expect(link).toHaveClass("whitespace-nowrap");
    for (const name of LINKS) expect(within(menu).getByRole("link", { name })).toBeInTheDocument();
  });

  it("below 1101 px the four links stay reachable, on a strip under the bar", async () => {
    await renderDesk();
    const strip = within(screen.getByRole("banner")).getByRole("navigation", { name: "Guichet, navigation mobile" });
    expect(strip).toHaveClass("min-[1101px]:hidden");
    expect(strip).not.toHaveClass("hidden");
    // No native scrollbar: the project's ScrollArea carries the row.
    expect(strip.querySelector("[data-slot=scroll-area]")).not.toBeNull();
    expect(within(strip).getByRole("link", { name: "À traiter" })).toHaveAttribute("href", "/admin");
    expect(within(strip).getByRole("link", { name: "Boutiques" })).toHaveAttribute("href", "/admin?kind=shops");
    expect(within(strip).getByRole("link", { name: "Idées" })).toHaveAttribute("href", "/admin/ideas");
    expect(within(strip).getByRole("link", { name: "Traduction" })).toHaveAttribute("href", "/admin/translation");
  });

  it("« Argent » opens the fees and withdrawals, and is the current tab there (story 08-16)", async () => {
    await renderDesk("/admin/money/entries");
    for (const name of ["Guichet, rubriques", "Guichet, navigation mobile"]) {
      const money = within(screen.getByRole("navigation", { name })).getByRole("link", { name: "Argent" });
      expect(money).toHaveAttribute("href", "/admin/money/entries");
      expect(money).toHaveAttribute("aria-current", "page");
    }
  });

  it("the strip marks the current page, like the bar's menu", async () => {
    await renderDesk("/admin/translation");
    const strip = screen.getByRole("navigation", { name: "Guichet, navigation mobile" });
    expect(within(strip).getByRole("link", { name: "Traduction" })).toHaveAttribute("aria-current", "page");
    for (const name of ["À traiter", "Boutiques", "Idées"]) {
      expect(within(strip).getByRole("link", { name })).not.toHaveAttribute("aria-current");
    }
  });
});
