import { setViewport } from "@binah/ui/test/viewport";
import { screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

/** Story 09-03: `/admin/orders/BNH-…`, the owner confirms a handover by hand, with a reason. */
const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, replace: vi.fn(), push }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/orders/BNH-1612-0042",
}));
vi.mock("@/i18n/navigation", async () => {
  const actual = await vi.importActual<typeof import("@/i18n/navigation")>("@/i18n/navigation");
  return { ...actual, useRouter: () => ({ refresh, replace: vi.fn(), push }) };
});
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("next-intl/server", () => ({
  getLocale: async () => "fr",
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "adminOrders" }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const READY = {
  ref: "BNH-1612-0042",
  status: "READY_FOR_HANDOVER",
  mode: "CUSTOMER_PICKUP",
  shopName: "Page 237",
  shopDistrict: "Bastos",
  titles: ["Les Impatientes", "Kirikou"],
  totalXaf: 10500,
  readyAt: "2026-12-16T09:20:00.000Z",
  handedOverAt: null,
  handedOverByAdmin: false,
  handoverBlocked: false,
  renewalsLeft: 3,
};
const gets: string[] = [];
let getReply: { status: number; body?: unknown } = { status: 200, body: READY };
const client = {
  GET: async (path: string, init: { params: { path: { ref: string } } }) => {
    // Story 08-13: « Commandes » reads the late orders too; none here.
    if (path === "/v1/admin/escrow/late") return { data: { total: 0, orders: [] }, error: undefined, response: new Response(null, { status: 200 }) };
    gets.push(`${path} ${init.params.path.ref}`);
    const ok = getReply.status === 200;
    return { data: ok ? getReply.body : undefined, error: ok ? undefined : getReply.body, response: new Response(null, { status: getReply.status }) };
  },
};
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));
// The terms are accepted (terms-private-pages.test.tsx covers the pages that wait for it).
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

const { default: AdminOrderPage } = await import("@/app/[locale]/(admin)/admin/orders/[ref]/page");
const { default: AdminOrdersPage } = await import("@/app/[locale]/(admin)/admin/orders/page");
const { confirmHandover, handoverReasonFits, tidyHandoverReason } = await import("@/lib/admin-orders");
const { adminNavItems, currentAdminTab } = await import("@/lib/admin-nav");

type Call = { url: string; method: string; body: unknown };
const calls: Call[] = [];
let postReply: () => Response = () => Response.json({ ...READY, status: "HANDED_OVER", handedOverAt: "2026-12-16T14:04:00.000Z", handedOverByAdmin: true });

beforeEach(() => {
  calls.length = 0;
  gets.length = 0;
  getReply = { status: 200, body: READY };
  postReply = () => Response.json({ ...READY, status: "HANDED_OVER", handedOverAt: "2026-12-16T14:04:00.000Z", handedOverByAdmin: true });
  for (const fn of [...Object.values(toast), push, refresh]) fn.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      calls.push({ url: input, method: init?.method ?? "GET", body: init?.body ? JSON.parse(init.body as string) : undefined });
      return postReply();
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const page = async (ref = "bnh-1612-0042") => renderWithIntl(await AdminOrderPage({ params: Promise.resolve({ ref }) }));

describe("the owner’s order page (story 09-03)", () => {
  it("reads the order by its ref (any case) from the admin route: shop, books, total, status; never a code", async () => {
    setViewport(1440);
    await page();
    expect(gets).toEqual(["/v1/admin/orders/{ref} BNH-1612-0042"]);
    const order = screen.getByRole("region", { name: "BNH-1612-0042" });
    expect(order.textContent).toContain("Prête · à retirer");
    expect(order.textContent).toContain("Page 237 · Bastos");
    expect(order.textContent).toContain("Les Impatientes, Kirikou");
    // The DTO has no code field: no 4 digits on the page but the ref's.
    expect((order.textContent ?? "").replace(/BNH-\d{4}-\d{4}/g, "")).not.toMatch(/\d{4}/);
  });

  it("confirms with a reason in an AlertOverlay (10 characters fit): the call, the toast, the page read again", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    await page();
    await user.click(screen.getByRole("button", { name: "Confirmer la remise" }));
    const alert = await screen.findByRole("alertdialog", { name: "Confirmer la remise de BNH-1612-0042 ?" });
    await user.type(within(alert).getByRole("textbox", { name: "Motif" }), "trop court");
    await user.click(within(alert).getByRole("button", { name: "Confirmer la remise" }));
    // « trop court » is exactly 10 characters: the shortest reason that fits.
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({ url: "/api/v1/admin/orders/BNH-1612-0042/handover", method: "POST", body: { reason: "trop court" } });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Commande BNH-1612-0042 remise."));
    expect(refresh).toHaveBeenCalled();
  });

  it("a reason under 10 characters: said under the field, the drawer stays on a phone, nothing sent", async () => {
    setViewport(390);
    const user = userEvent.setup();
    await page();
    await user.click(screen.getByRole("button", { name: "Confirmer la remise" }));
    const drawer = await screen.findByRole("alertdialog", { name: "Confirmer la remise de BNH-1612-0042 ?" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "alert-drawer");
    await user.type(within(drawer).getByRole("textbox", { name: "Motif" }), "  sans tel ");
    await user.click(within(drawer).getByRole("button", { name: "Confirmer la remise" }));
    expect(within(drawer).getByRole("alert").textContent).toBe("Le motif doit faire au moins 10 caractères.");
    expect(calls).toEqual([]);
  });

  it("already handed over meanwhile: an info toast, and the page is read again", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    postReply = () => Response.json({ error: { code: "ORDER_ALREADY_HANDED_OVER" } }, { status: 409 });
    await page();
    await user.click(screen.getByRole("button", { name: "Confirmer la remise" }));
    const alert = await screen.findByRole("alertdialog");
    await user.type(within(alert).getByRole("textbox", { name: "Motif" }), "client sans téléphone, remise vue en boutique");
    await user.click(within(alert).getByRole("button", { name: "Confirmer la remise" }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("Cette commande est déjà remise."));
    expect(refresh).toHaveBeenCalled();
  });

  it("the desk's gate refuses between the page and the click (second factor's 12 hours over, story 10-07): no toast, the page is read again for the code screen (review 3, P1)", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    postReply = () => Response.json({ error: { code: "SECOND_FACTOR_REQUIRED" } }, { status: 403 });
    await page();
    await user.click(screen.getByRole("button", { name: "Confirmer la remise" }));
    const alert = await screen.findByRole("alertdialog");
    await user.type(within(alert).getByRole("textbox", { name: "Motif" }), "client sans téléphone, remise vue en boutique");
    await user.click(within(alert).getByRole("button", { name: "Confirmer la remise" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    for (const fn of Object.values(toast)) expect(fn).not.toHaveBeenCalled();
  });

  it("the admin's own order (buyer or shop): an error toast that says another admin confirms it (review 3, P3)", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    postReply = () => Response.json({ error: { code: "OWN_ORDER" } }, { status: 409 });
    await page();
    await user.click(screen.getByRole("button", { name: "Confirmer la remise" }));
    const alert = await screen.findByRole("alertdialog");
    await user.type(within(alert).getByRole("textbox", { name: "Motif" }), "client sans téléphone, remise vue en boutique");
    await user.click(within(alert).getByRole("button", { name: "Confirmer la remise" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Vous êtes l’acheteur ou la boutique de cette commande : un autre administrateur la confirme."));
    expect(refresh).toHaveBeenCalled();
  });

  it("handed over by the owner: « Remise confirmée par Binah Shelf », no button", async () => {
    getReply = { status: 200, body: { ...READY, status: "HANDED_OVER", handedOverAt: "2026-12-16T14:04:00.000Z", handedOverByAdmin: true } };
    await page();
    expect(screen.getByRole("status").textContent).toContain("Remise confirmée par Binah Shelf");
    expect(screen.queryByRole("button", { name: "Confirmer la remise" })).toBeNull();
  });

  it("blocked code: said, and the owner may still confirm", async () => {
    getReply = { status: 200, body: { ...READY, handoverBlocked: true } };
    await page();
    expect(screen.getByText("Code bloqué après trop de codes faux : le lecteur peut en demander un nouveau.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Confirmer la remise" })).toBeTruthy();
  });

  it("blocked with no new code left: the owner reads that only their confirmation closes it (review 2, P3)", async () => {
    getReply = { status: 200, body: { ...READY, handoverBlocked: true, renewalsLeft: 0 } };
    await page();
    expect(screen.getByText("Code bloqué après trop de codes faux, et le lecteur a déjà demandé ses 3 nouveaux codes : seule votre confirmation peut clore la remise.")).toBeTruthy();
    expect(screen.queryByText("Code bloqué après trop de codes faux : le lecteur peut en demander un nouveau.")).toBeNull();
    expect(screen.getByRole("button", { name: "Confirmer la remise" })).toBeTruthy();
  });

  it("not ready: no button, why said", async () => {
    getReply = { status: 200, body: { ...READY, status: "ACCEPTED", readyAt: null } };
    await page();
    expect(screen.queryByRole("button", { name: "Confirmer la remise" })).toBeNull();
    expect(screen.getByText("Seule une commande prête peut être confirmée remise.")).toBeTruthy();
  });

  it("unknown ref: said under the search; not a ref: no call", async () => {
    getReply = { status: 404, body: { error: { code: "ORDER_NOT_FOUND" } } };
    await page("BNH-1612-0099");
    expect(screen.getByRole("status").textContent).toBe("Aucune commande BNH-1612-0099.");
    gets.length = 0;
    await page("nope");
    expect(gets).toEqual([]);
  });

  it("refused by the desk's gate (404 NOT_FOUND, 403 SECOND_FACTOR_REQUIRED, 401): nothing rendered, the layout shows the 404 or the code screen (story 10-07)", async () => {
    for (const reply of [
      { status: 404, body: { error: { code: "NOT_FOUND" } } },
      { status: 403, body: { error: { code: "SECOND_FACTOR_REQUIRED" } } },
      { status: 401, body: { error: { code: "UNAUTHENTICATED" } } },
    ]) {
      getReply = reply;
      expect(await AdminOrderPage({ params: Promise.resolve({ ref: "BNH-1612-0042" }) })).toBeNull();
    }
    // An unknown order is said under the search, not refused.
    getReply = { status: 404, body: { error: { code: "ORDER_NOT_FOUND" } } };
    expect(await AdminOrderPage({ params: Promise.resolve({ ref: "BNH-1612-0042" }) })).not.toBeNull();
  });

  it("the search opens an order by its ref, any case; a wrong ref is said", async () => {
    const user = userEvent.setup();
    renderWithIntl(await AdminOrdersPage());
    const field = screen.getByRole("textbox", { name: "Référence de la commande" });
    await user.type(field, "bnh-12");
    await user.click(screen.getByRole("button", { name: "Ouvrir" }));
    expect(screen.getByRole("alert").textContent).toBe("Une référence ressemble à BNH-1612-0042.");
    await user.clear(field);
    await user.type(field, " bnh-1612-0042 ");
    await user.click(screen.getByRole("button", { name: "Ouvrir" }));
    expect(push).toHaveBeenCalledWith("/admin/orders/BNH-1612-0042");
  });
});

describe("the owner’s handover helpers and tab (story 09-03)", () => {
  it("the reason: 10 to 300 code points once tidied, as the API counts", () => {
    expect(handoverReasonFits("  sans tel ")).toBe(false);
    expect(handoverReasonFits("sans  phone")).toBe(true);
    expect(handoverReasonFits("é".repeat(300))).toBe(true);
    expect(handoverReasonFits("é".repeat(301))).toBe(false);
  });

  it("the reason drops a pasted hidden character before it is counted and sent, so the API never refuses it", async () => {
    const pasted = "client\u200b sans\u202e téléphone\u0000";
    expect(tidyHandoverReason(pasted)).toBe("client sans téléphone");
    expect(/[\p{Cc}\p{Cf}]/u.test(tidyHandoverReason(pasted))).toBe(false);
    expect(handoverReasonFits("\u200b".repeat(12) + "court")).toBe(false);
    const send = vi.fn(async () => Response.json({}, { status: 500 })) as unknown as typeof fetch;
    await confirmHandover("BNH-1612-0042", pasted, send);
    const [, init] = (send as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as { reason: string };
    expect(body.reason).toBe("client sans téléphone");
  });

  it("confirmHandover: each refusal by its code; a ref that is not one is never sent", async () => {
    const answer = (body: unknown, status: number) => vi.fn(async () => Response.json(body, { status })) as unknown as typeof fetch;
    expect(await confirmHandover("BNH-1612-0042", "motif valable", answer({ error: { code: "ORDER_NOT_READY" } }, 409))).toEqual({ ok: false, error: "notReady" });
    expect(await confirmHandover("BNH-1612-0042", "motif valable", answer({ error: { code: "ORDER_NOT_FOUND" } }, 404))).toEqual({ ok: false, error: "missing" });
    expect(await confirmHandover("BNH-1612-0042", "motif valable", answer({ error: { code: "OWN_ORDER" } }, 409))).toEqual({ ok: false, error: "ownOrder" });
    expect(await confirmHandover("BNH-1612-0042", "motif valable", answer({}, 401))).toEqual({ ok: false, error: "refused" });
    expect(await confirmHandover("BNH-1612-0042", "motif valable", answer({ error: { code: "NOT_FOUND" } }, 404))).toEqual({ ok: false, error: "refused" });
    expect(await confirmHandover("BNH-1612-0042", "motif valable", answer({ error: { code: "SECOND_FACTOR_REQUIRED" } }, 403))).toEqual({ ok: false, error: "refused" });
    expect(await confirmHandover("BNH-1612-0042", "motif valable", answer({}, 500))).toEqual({ ok: false, error: "failed" });
    const never = vi.fn();
    expect(await confirmHandover("../x", "motif valable", never as unknown as typeof fetch)).toEqual({ ok: false, error: "missing" });
    expect(never).not.toHaveBeenCalled();
  });

  it("« Commandes » is a tab of the desk, lit on an order's page", () => {
    const t = createTranslator({ locale: "fr", messages, namespace: "adminNav" });
    const items = adminNavItems(t, null);
    expect(items.map((item) => item.label)).toEqual(["À traiter", "Boutiques", "Catalogue", "Idées", "Commandes", "Litiges", "Argent", "Traduction", "Réglages", "Journal"]);
    expect(currentAdminTab(items, "/fr/admin/orders/BNH-1612-0042", null)).toBe("orders");
    expect(currentAdminTab(items, "/fr/admin/orders", null)).toBe("orders");
    expect(currentAdminTab(items, "/fr/admin", null)).toBe("all");
  });
});
