import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

/** Story 10-03: « Toutes les boutiques » under the queue of `/admin?kind=shops`. */
const url = vi.hoisted(() => ({ params: new URLSearchParams("kind=shops") }));
const router = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => url.params,
  usePathname: () => "/admin",
}));
vi.mock("@/i18n/navigation", () => ({ useRouter: () => router, usePathname: () => "/admin" }));
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh: () => null }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("next-intl/server", () => ({
  getLocale: async () => "fr",
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "adminDesk" }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const client = { GET: async () => ({ data: { items: [] }, response: new Response(null, { status: 200 }) }) };
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));
// The terms are accepted (terms-private-pages.test.tsx covers the pages that wait for it).
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

const { default: AdminPage } = await import("@/app/[locale]/(admin)/admin/page");
const { suspensionReasonFits } = await import("@/lib/admin-shops");

const BAOBAB = {
  id: "0b0b0b0b-0000-4000-8000-000000000001",
  name: "Librairie Le Baobab",
  slug: "librairie-le-baobab",
  city: "YAOUNDE",
  district: "Mvog-Mbi",
  owner: "Aïcha N.",
  status: "APPROVED",
  publishedCount: 12,
  suspendedAt: null,
};
const PAGE = { ...BAOBAB, id: "0b0b0b0b-0000-4000-8000-000000000002", name: "Page 237", slug: "page-237", district: "Bastos", owner: null, status: "SUSPENDED", publishedCount: 0, suspendedAt: "2026-12-24T09:30:00.000Z" };

type Call = { url: string; method: string; body: unknown };
const calls: Call[] = [];
let listed: unknown[] = [BAOBAB, PAGE];
/** The numbers paid or about to be, of the shops listed (story 08-05). */
let payable: unknown[] = [];
let actionReply: () => Response = () => Response.json({ id: BAOBAB.id, status: "SUSPENDED", suspendedAt: "2026-12-24T09:30:00.000Z" });

beforeEach(() => {
  calls.length = 0;
  listed = [BAOBAB, PAGE];
  payable = [];
  actionReply = () => Response.json({ id: BAOBAB.id, status: "SUSPENDED", suspendedAt: "2026-12-24T09:30:00.000Z" });
  for (const fn of Object.values(toast)) fn.mockReset();
  router.refresh.mockReset();
  url.params = new URLSearchParams("kind=shops");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      calls.push({ url: input, method: init?.method ?? "GET", body: init?.body ? JSON.parse(init.body as string) : undefined });
      if (input.includes("/payout-numbers/payable")) return Response.json({ items: payable });
      if ((init?.method ?? "GET") === "GET") return Response.json({ items: listed, nextCursor: null });
      return actionReply();
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const page = async () => renderWithIntl(await AdminPage());
const lists = () => calls.filter((c) => c.method === "GET" && c.url.includes("/admin/shops")).map((c) => c.url);

describe("« Toutes les boutiques » (story 10-03)", () => {
  it("search and suspend", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    await page();
    expect(await screen.findByRole("heading", { name: "Toutes les boutiques" })).toBeInTheDocument();
    const baobab = await screen.findByText("Librairie Le Baobab");
    const row = baobab.closest("li")!;
    expect(within(row).getByText("Mvog-Mbi, Yaoundé")).toBeInTheDocument();
    expect(within(row).getByText("Tenue par Aïcha N.")).toBeInTheDocument();
    expect(within(row).getByText("12 livres en vente")).toBeInTheDocument();
    const page237 = screen.getByText("Page 237").closest("li")!;
    expect(within(page237).getByText("Suspendue depuis le 24 déc.")).toBeInTheDocument();
    expect(within(page237).getByRole("button", { name: "Réactiver Page 237" })).toBeInTheDocument();
    expect(lists()).toEqual(["/api/v1/admin/shops"]);

    // The search waits for a pause in typing, then reads the list again.
    fireEvent.change(screen.getByRole("searchbox", { name: "Rechercher une boutique" }), { target: { value: "baob" } });
    await waitFor(() => expect(lists()).toContain("/api/v1/admin/shops?q=baob"));
    await user.click(screen.getByRole("radio", { name: "Suspendues" }));
    await waitFor(() => expect(lists()).toContain("/api/v1/admin/shops?q=baob&status=suspended"));

    await user.click(await screen.findByRole("button", { name: "Suspendre Librairie Le Baobab" }));
    const alert = await screen.findByRole("alertdialog", { name: "Suspendre Librairie Le Baobab ?" });
    expect(alert).toHaveAttribute("data-overlay-mode", "alert");
    // A reason too short: said under the field, nothing sent, the dialog stays.
    await user.type(within(alert).getByRole("textbox", { name: "Raison" }), "abcd");
    await user.click(within(alert).getByRole("button", { name: "Suspendre" }));
    expect(within(alert).getByRole("alert")).toHaveTextContent("Écrivez au moins 5 caractères.");
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);

    await user.type(within(alert).getByRole("textbox", { name: "Raison" }), "  vend des copies piratées");
    await user.click(within(alert).getByRole("button", { name: "Suspendre" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Librairie Le Baobab est suspendue."));
    expect(calls.filter((c) => c.method === "POST")).toEqual([
      { url: `/api/v1/admin/shops/${BAOBAB.id}/suspend`, method: "POST", body: { reason: "abcd vend des copies piratées" } },
    ]);
  });

  it("reinstating on a phone", async () => {
    setViewport(390);
    const user = userEvent.setup();
    actionReply = () => Response.json({ id: PAGE.id, status: "APPROVED", suspendedAt: null });
    await page();
    await user.click(await screen.findByRole("button", { name: "Réactiver Page 237" }));
    const drawer = await screen.findByRole("alertdialog", { name: "Réactiver Page 237 ?" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "alert-drawer");
    await user.type(within(drawer).getByRole("textbox", { name: "Raison" }), "Pièces fournies le 26 déc.");
    await user.click(within(drawer).getByRole("button", { name: "Réactiver" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Page 237 est de nouveau en ligne."));
    expect(calls.find((c) => c.method === "POST")?.url).toBe(`/api/v1/admin/shops/${PAGE.id}/reinstate`);
  });

  it("a shop no longer suspendable: an info toast, and the list is read again", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    actionReply = () => Response.json({ error: { code: "SHOP_NOT_SUSPENDABLE" } }, { status: 409 });
    await page();
    await user.click(await screen.findByRole("button", { name: "Suspendre Librairie Le Baobab" }));
    const alert = await screen.findByRole("alertdialog");
    await user.type(within(alert).getByRole("textbox", { name: "Raison" }), "vend des copies");
    await user.click(within(alert).getByRole("button", { name: "Suspendre" }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith(messages.adminDesk.shops.errors.notSuspendable));
    await waitFor(() => expect(lists()).toHaveLength(2));
  });

  it("the gate refuses a suspension (the second factor's 12 hours over): a refresh brings the code screen back, no toast (story 10-07)", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    actionReply = () => Response.json({ error: { code: "SECOND_FACTOR_REQUIRED" } }, { status: 403 });
    await page();
    await user.click(await screen.findByRole("button", { name: "Suspendre Librairie Le Baobab" }));
    const alert = await screen.findByRole("alertdialog");
    await user.type(within(alert).getByRole("textbox", { name: "Raison" }), "vend des copies");
    await user.click(within(alert).getByRole("button", { name: "Suspendre" }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(toast.error).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("the gate refuses the list itself (404 to anyone but an admin): a refresh, never « La liste n'a pas pu être lue » (story 10-07)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: { code: "NOT_FOUND" } }, { status: 404 })));
    await page();
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it("nothing matches: an honest empty state; not on the « Tout » tab", async () => {
    setViewport(1440);
    listed = [];
    await page();
    expect(await screen.findByText("Aucune boutique validée pour l’instant")).toBeInTheDocument();
    url.params = new URLSearchParams();
    const { container } = await page();
    expect(within(container).queryByRole("heading", { name: "Toutes les boutiques" })).toBeNull();
  });

  it("a slow older answer never replaces a newer one (review P3)", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    let releaseFirst: (response: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string) => {
        calls.push({ url: input, method: "GET", body: undefined });
        // The first read (no filter) answers late, after the « Suspendues » one.
        if (input === "/api/v1/admin/shops") return new Promise<Response>((resolve) => (releaseFirst = resolve));
        return Promise.resolve(Response.json({ items: [PAGE], nextCursor: null }));
      }),
    );
    await page();
    await waitFor(() => expect(lists()).toEqual(["/api/v1/admin/shops"]));
    await user.click(screen.getByRole("radio", { name: "Suspendues" }));
    expect(await screen.findByText("Page 237")).toBeInTheDocument();
    releaseFirst(Response.json({ items: [BAOBAB], nextCursor: null }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByText("Librairie Le Baobab")).toBeNull();
    expect(screen.getByText("Page 237")).toBeInTheDocument();
  });

  it("the reason's bounds are counted as the API counts them", () => {
    expect(suspensionReasonFits("abcd")).toBe(false);
    expect(suspensionReasonFits("  ab   c  ")).toBe(false);
    expect(suspensionReasonFits("abcde")).toBe(true);
    expect(suspensionReasonFits("x".repeat(300))).toBe(true);
    expect(suspensionReasonFits("x".repeat(301))).toBe(false);
  });
});

describe("« Bloquer ce numéro » in « Toutes les boutiques » (story 08-05, review 2)", () => {
  const paid = { id: "n-1", storeId: BAOBAB.id, status: "ACTIVE", operator: "MTN", phoneMasked: "+237 6•• •• •• 21", holderName: "NGONO MARIE", activeFrom: "2026-12-01T09:00:00.000Z" };
  const coming = { ...paid, id: "n-2", status: "SCHEDULED", phoneMasked: "+237 6•• •• •• 08", holderName: null, activeFrom: "2027-01-03T09:30:00.000Z" };

  it.each([1440, 390])("each number paid or about to be, on its shop's row only; blocking asks a reason, at %i px", async (width) => {
    setViewport(width);
    const user = userEvent.setup();
    payable = [paid, coming];
    actionReply = () => Response.json({ id: paid.id, status: "REFUSED" });
    await page();
    const row = (await screen.findByText("Librairie Le Baobab")).closest("li")!;
    await waitFor(() => expect(row).toHaveTextContent("Numéro payé : MTN · +237 6•• •• •• 21 · NGONO MARIE"));
    expect(row).toHaveTextContent("Numéro prévu le 3 janv. 2027 : MTN · +237 6•• •• •• 08");
    expect(screen.getByText("Page 237").closest("li")).not.toHaveTextContent("+237");
    expect(calls.filter((c) => c.url.includes("payable")).at(-1)!.url).toBe(`/api/v1/admin/payout-numbers/payable?storeId=${BAOBAB.id}&storeId=${PAGE.id}`);

    await user.click(within(row).getByRole("button", { name: "Bloquer le numéro +237 6•• •• •• 21 de Librairie Le Baobab" }));
    const ask = await screen.findByRole("alertdialog", { name: /^Bloquer ce numéro\s\?$/ });
    expect(ask).toHaveTextContent("Rien ne sera versé au +237 6•• •• •• 21 pour cette boutique.");
    await user.type(within(ask).getByRole("textbox", { name: "Raison" }), "court");
    await user.click(within(ask).getByRole("button", { name: "Bloquer" }));
    expect(within(ask).getByRole("alert")).toHaveTextContent("10 caractères au moins");
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);

    await user.type(within(ask).getByRole("textbox", { name: "Raison" }), " : la boutique a appelé");
    const reads = lists().length;
    await user.click(within(ask).getByRole("button", { name: "Bloquer" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Le numéro de Librairie Le Baobab est bloqué."));
    expect(calls.filter((c) => c.method === "POST")).toEqual([{ url: "/api/v1/admin/payout-numbers/n-1/block", method: "POST", body: { reason: "court : la boutique a appelé" } }]);
    await waitFor(() => expect(lists().length).toBeGreaterThan(reads));
  });

  it("a suspended shop's number is not said paid (review 3, P3-8)", async () => {
    setViewport(1440);
    payable = [{ ...paid, storeId: PAGE.id }];
    await page();
    const row = (await screen.findByText("Page 237")).closest("li")!;
    await waitFor(() => expect(row).toHaveTextContent("Numéro non payé tant que la boutique est suspendue : MTN · +237 6•• •• •• 21"));
    expect(row).not.toHaveTextContent("Numéro payé");
    expect(within(row).getByRole("button", { name: "Bloquer le numéro +237 6•• •• •• 21 de Page 237" })).toBeInTheDocument();
  });

  it("a number that moved meanwhile: said, and the list is read again", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    payable = [paid];
    actionReply = () => Response.json({ error: { code: "PAYOUT_NUMBER_STALE" } }, { status: 409 });
    await page();
    await user.click(await screen.findByRole("button", { name: /^Bloquer le numéro/ }));
    const ask = await screen.findByRole("alertdialog");
    await user.type(within(ask).getByRole("textbox", { name: "Raison" }), "La boutique a appelé.");
    await user.click(within(ask).getByRole("button", { name: "Bloquer" }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith(messages.adminDesk.shops.payout.errors.moved));
    await waitFor(() => expect(lists()).toHaveLength(2));
    expect(toast.success).not.toHaveBeenCalled();
  });
});
