import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

/** Story 10-01: the guichet's tabs (« Idées » and its count) and `/admin/ideas`. */
const nav = vi.hoisted(() => ({ pathname: "/admin/ideas", search: "" }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
  usePathname: () => nav.pathname,
}));
const SessionRefresh = vi.fn((_props: unknown) => null);
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "adminIdeas" }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const answer: { status: number; data?: unknown } = { status: 200 };
const client = { GET: vi.fn(async () => ({ data: answer.data, response: new Response(null, { status: answer.status }) })) };
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));
// The terms are accepted (terms-private-pages.test.tsx covers the pages that wait for it).
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

const { default: IdeasPage } = await import("@/app/[locale]/(admin)/admin/ideas/page");
const { AdminNavLinks } = await import("@/components/admin/admin-nav-links");
const { adminNavItems } = await import("@/lib/admin-nav");

const HOUR = 3_600_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const IDEAS = [
  { id: "a1", text: "Pouvoir réserver un livre pour samedi", page: "/help", role: "READER", locale: "fr", author: { name: "Aïcha N.", deleted: false }, createdAt: ago(2 * HOUR), readAt: null },
  { id: "a2", text: "<b>Voir</b> https://exemple.cm en lien", page: "/help", role: "SELLER", locale: "en", author: { name: null, deleted: true }, createdAt: ago(5 * 60_000), readAt: null },
  { id: "a3", text: "Une idée déjà lue par l’équipe", page: null, role: "READER", locale: null, author: { name: "Paul M.", deleted: false }, createdAt: ago(30 * HOUR), readAt: ago(HOUR) },
];
const t = createTranslator({ locale: "fr", messages, namespace: "adminNav" });
const showNav = (unread: number | null) => renderWithIntl(<AdminNavLinks label="Guichet, rubriques" items={adminNavItems(t, unread)} />);

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  refresh.mockReset();
  for (const fn of Object.values(toast)) fn.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  nav.pathname = "/admin/ideas";
  nav.search = "";
  setViewport(1440);
});
afterEach(() => vi.unstubAllGlobals());

describe("the guichet's tabs (story 10-01)", () => {
  it("lists À traiter, Boutiques, Catalogue (story 10-04), Idées with its unread count, Commandes (story 09-03), Litiges (story 09-05), Argent (stories 08-09, 08-16), Traduction, Réglages (story 08-12), Journal (story 10-02); « Idées » is current on /admin/ideas", () => {
    showNav(2);
    const tabs = within(screen.getByRole("navigation", { name: "Guichet, rubriques" })).getAllByRole("link");
    expect(tabs.map((tab) => tab.getAttribute("href"))).toEqual(["/admin", "/admin?kind=shops", "/admin/catalogue", "/admin/ideas", "/admin/orders", "/admin/disputes", "/admin/money", "/admin/translation", "/admin/settings", "/admin/journal"]);
    expect(tabs[3]).toHaveAccessibleName("Idées (2 idées à lire)");
    expect(tabs[3]).toHaveAttribute("aria-current", "page");
    expect(tabs.filter((tab) => tab.getAttribute("aria-current"))).toHaveLength(1);
  });

  it("no unread idea, no count", () => {
    showNav(0);
    expect(screen.getByRole("link", { name: "Idées" })).toBeInTheDocument();
  });

  it("« Traduction » stays current on /admin/translation, and the queue's tabs on /admin", () => {
    nav.pathname = "/admin/translation";
    const { unmount } = showNav(1);
    expect(screen.getByRole("link", { name: "Traduction" })).toHaveAttribute("aria-current", "page");
    unmount();
    nav.pathname = "/admin";
    nav.search = "kind=shops";
    showNav(1);
    expect(screen.getByRole("link", { name: "Boutiques" })).toHaveAttribute("aria-current", "page");
  });

  it("« À traiter » never names ideas", () => {
    expect(JSON.stringify(messages.adminDesk)).not.toMatch(/(^|[^a-zà-ÿ])idées?/i);
  });
});

describe("/admin/ideas (story 10-01)", () => {
  const show = async (items = IDEAS, unreadCount = 2) => {
    answer.status = 200;
    answer.data = { items, unreadCount };
    return renderWithIntl(await IdeasPage());
  };

  it("shows the unread ones first, as rows: plain text, « Aïcha N. · lecteur · il y a 2 h », the page, « Marquer lue »", async () => {
    await show();
    expect(client.GET).toHaveBeenCalledWith("/v1/admin/ideas", expect.objectContaining({ params: { query: { state: "all" } } }));
    expect(screen.getByText("2 idées à lire")).toBeInTheDocument();
    const rows = within(screen.getByRole("list", { name: "Idées reçues" })).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("Pouvoir réserver un livre pour samedi");
    expect(rows[0]).toHaveTextContent("Aïcha N. · lecteur · il y a 2 h · en français");
    expect(rows[0]).toHaveTextContent("Envoyée depuis /help");
    expect(within(rows[0]!).getByRole("button", { name: /^Marquer lue l’idée/ })).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent("Compte supprimé · libraire · il y a 5 min");
    expect(rows[1]!.querySelector("b, a")).toBeNull();
    expect(rows[1]).toHaveTextContent("<b>Voir</b> https://exemple.cm en lien");
    expect(rows[2]).toHaveTextContent("Lue");
    expect(within(rows[2]!).queryByRole("button")).toBeNull();
  });

  it("« Marquer lue » posts once, shows it read and refreshes the tab's count", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await show();
    const row = within(screen.getByRole("list", { name: "Idées reçues" })).getAllByRole("listitem")[0]!;
    fireEvent.click(within(row).getByRole("button", { name: /^Marquer lue/ }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Idée marquée lue."));
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/admin/ideas/a1/read");
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: "POST" });
    expect(refresh).toHaveBeenCalled();
    expect(within(row).queryByRole("button")).toBeNull();
    expect(row).toHaveTextContent("Lue");
  });

  it("an idea gone says « Cette idée est introuvable. »", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: { code: "IDEA_NOT_FOUND" } }), { status: 404 }));
    await show();
    fireEvent.click(screen.getAllByRole("button", { name: /^Marquer lue/ })[0]!);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Cette idée est introuvable."));
  });

  it("no idea yet: an honest empty state", async () => {
    await show([], 0);
    expect(screen.getByText("Pas encore d’idée.")).toBeInTheDocument();
    expect(screen.getByText("Tout est lu.")).toBeInTheDocument();
  });

  it("refused by the guichet's gate (404, 403, 401): nothing, the layout shows the 404 or the code screen (story 10-07)", async () => {
    answer.data = undefined;
    for (const status of [404, 403, 401]) {
      answer.status = status;
      expect(await IdeasPage()).toBeNull();
    }
    expect(SessionRefresh).not.toHaveBeenCalled();
  });
});
