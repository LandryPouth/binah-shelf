import { render, screen } from "@testing-library/react";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
import messages from "../messages/fr.json";

/** Story 08-13: the guichet counts the orders paid 7 days ago and not handed over, and « Commandes » lists them. */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin",
}));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh: () => null }));
const page = vi.hoisted(() => ({ locale: "fr" as "fr" | "en" }));
vi.mock("next-intl/server", () => ({
  getLocale: async () => page.locale,
  getTranslations: async (namespace: string) =>
    page.locale === "en"
      ? createTranslator({ locale: "en", messages: english, namespace: namespace as "adminOrders" })
      : createTranslator({ locale: "fr", messages, namespace: namespace as "adminOrders" }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

let late: { status: number; data?: unknown } | "network";
const reads: string[] = [];
const client = {
  GET: async (path: string) => {
    reads.push(path);
    const count = path === "/v1/admin/escrow/late/count";
    if ((count || path === "/v1/admin/escrow/late") && late === "network") throw new TypeError("fetch failed");
    const read = late as { status: number; data?: { total: number } };
    const answer = count ? { status: read.status, data: read.data && { total: read.data.total } } : path === "/v1/admin/escrow/late" ? read : { status: 200, data: { items: [], total: 0 } };
    return { data: answer.data, response: new Response(null, { status: answer.status }) };
  },
};
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));

const { default: DeskPage } = await import("@/app/[locale]/(admin)/admin/page");
const { default: OrdersPage } = await import("@/app/[locale]/(admin)/admin/orders/page");

const row = (ref: string, over: Record<string, unknown> = {}) => ({ ref, shopName: "Page 237", paidAt: "2026-12-16T10:00:00.000Z", heldXaf: 15_690, disputeOpen: false, ...over });
const ROWS = [row("BNH-1612-0001", { disputeOpen: true }), row("BNH-1712-0002", { shopName: "Le Baobab", paidAt: "2026-12-17T10:00:00.000Z", heldXaf: 14_000 })];
const answered = (orders: unknown[], total = orders.length) => ({ status: 200, data: { total, orders } });
const plain = (el: Element | null | undefined) => el?.textContent?.replace(/[\u00a0\u202f]/g, " ") ?? "";

async function show(Page: () => Promise<ReactNode>, locale: "fr" | "en" = "fr") {
  page.locale = locale;
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "fr" ? messages : english}>
      {await Page()}
    </NextIntlClientProvider>,
  );
}
const list = () => document.querySelector("[data-slot=late-orders]");

beforeEach(() => {
  late = answered(ROWS);
  reads.length = 0;
});

describe("the orders not handed over after 7 days (story 08-13)", () => {
  it.each([
    ["fr", 1, "1 commande payée, pas encore remise après 7 jours"],
    ["fr", 2, "2 commandes payées, pas encore remises après 7 jours"],
    ["en", 1, "1 paid order not handed over after 7 days"],
    ["en", 2, "2 paid orders not handed over after 7 days"],
  ] as const)("the guichet, %s, %i: the sentence links to « Commandes »", async (locale, count, sentence) => {
    late = answered(ROWS.slice(0, count));
    await show(DeskPage, locale);
    expect(screen.getByRole("link", { name: sentence })).toHaveAttribute("href", expect.stringMatching(/\/admin\/orders$/));
  });

  it("the guichet asks for the count alone, never the list", async () => {
    await show(DeskPage);
    expect(reads).toContain("/v1/admin/escrow/late/count");
    expect(reads).not.toContain("/v1/admin/escrow/late");
  });

  it.each([
    ["failing", { status: 500 }],
    ["unreachable", "network"],
  ] as const)("the read %s: the guichet shows without the sentence, « Commandes » without the list", async (_name, answer) => {
    late = answer;
    const desk = await show(DeskPage);
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    expect(document.body.textContent).not.toContain("après 7 jours");
    desk.unmount();
    await show(OrdersPage);
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    expect(screen.getByRole("textbox")).toBeTruthy();
    expect(list()).toBeNull();
  });

  it("the guichet says nothing when there is none", async () => {
    late = answered([]);
    await show(DeskPage);
    expect(document.body.textContent).not.toContain("après 7 jours");
  });

  it("« Commandes » lists them in the API's order, each opening its order", async () => {
    await show(OrdersPage);
    expect(screen.getByRole("heading", { level: 2, name: "Payées, pas encore remises" })).toBeTruthy();
    expect(plain(list())).toContain("L’argent reste gardé. Rien n’est versé ni remboursé tout seul.");
    const links = [...list()!.querySelectorAll("li a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual([expect.stringMatching(/\/admin\/orders\/BNH-1612-0001$/), expect.stringMatching(/\/admin\/orders\/BNH-1712-0002$/)]);
    expect(plain(links[0])).toContain("BNH-1612-0001");
    expect(plain(links[0])).toContain("Page 237");
    expect(plain(links[0])).toContain("Payée le 16 déc. 2026 · 15 690 F gardés · Litige ouvert");
    expect(plain(links[1])).toContain("Le Baobab");
    expect(plain(links[1])).toContain("Payée le 17 déc. 2026 · 14 000 F gardés");
    expect(plain(links[1])).not.toContain("Litige ouvert");
    expect(plain(list())).not.toMatch(/Et \d+ autre/);
  });

  it("in English", async () => {
    await show(OrdersPage, "en");
    expect(screen.getByRole("heading", { level: 2, name: "Paid, not handed over yet" })).toBeTruthy();
    expect(plain(list())).toContain("The money stays held. Nothing is paid out or refunded on its own.");
    expect(plain(list())).toContain("Paid on 16 Dec 2026 · 15,690 FCFA held · Dispute open");
  });

  it("more than the rows sent: the rest is counted, never dropped in silence", async () => {
    late = answered(ROWS, 103);
    await show(OrdersPage);
    expect(plain(list())).toContain("Et 101 autres, plus récentes.");
  });

  it("none: no section", async () => {
    late = answered([]);
    await show(OrdersPage);
    expect(list()).toBeNull();
    expect(screen.queryByRole("heading", { level: 2, name: "Payées, pas encore remises" })).toBeNull();
  });

  it("the desk's gate refusing: the page shows nothing of the list", async () => {
    late = { status: 404 };
    page.locale = "fr";
    expect(await OrdersPage()).toBeNull();
  });
});
