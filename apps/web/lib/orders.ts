import { formatTime } from "@binah/shared";
import type { ApiClient, BackToCart, Order, OrderList } from "@binah/openapi-client";
import type { OrderTab } from "@binah/shared";
import { NO_DATE } from "@/lib/format";
import { fetchWithSession } from "./session-client";

/** An order as its page reads it: the buyer's own, none (unknown or another's), or signed out meanwhile. */
export type OrderRead = { kind: "order"; order: Order } | { kind: "notFound" } | { kind: "signedOut" };

/** `GET /v1/orders/{ref}` through a client that speaks for the visitor (`visitorApi()`). Throws when the API fails. */
export async function readOrder(client: ApiClient, ref: string): Promise<OrderRead> {
  const { data, response } = await client.GET("/v1/orders/{ref}", { params: { path: { ref } }, cache: "no-store" });
  if (response.status === 401) return { kind: "signedOut" };
  if (response.status === 404 || response.status === 400) return { kind: "notFound" };
  if (!data) throw new Error(`GET /v1/orders/{ref} failed with status ${response.status}`);
  return { kind: "order", order: data };
}

/**
 * The ref of `/orders/[ref]` as Next gives it (already decoded: never decoded again, so a lone
 * `%` is no order instead of a URIError), upper-cased; anything not shaped BNH-DDMM-NNNN is null
 * and the page is the 404 one.
 */
export function orderRefOf(param: string): string | null {
  const ref = param.toUpperCase();
  return /^BNH-\d{4}-\d{4}$/.test(ref) ? ref : null;
}

/**
 * The hold's end as Douala reads it (UTC+1 all year): « 14 h 32 » in French, as the boards write
 * it; « 14:32 » in English (`formatTime`, story 12-03). Its spaces do not break: at 390 px
 * « 3 / h 09 » was cut over two lines (story 08-11).
 */
export function doualaTime(at: string | Date, locale: string = "fr"): string {
  let time: string;
  try {
    time = formatTime(locale, at);
  } catch (error) {
    // Not a date (story 12-03, review 2 P2-2): a dash on the order page, never a crashed page.
    if (error instanceof RangeError) return NO_DATE;
    throw error;
  }
  if (locale === "en") return time;
  const [hour, minute] = time.split(":");
  return `${Number(hour)}\u00a0h\u00a0${minute}`;
}

/** « Mes commandes »'s tabs, in the boards' order (story 07-05; « Litige » is epic 09's). */
export const ORDER_LIST_TABS = ["all", "active", "received"] as const satisfies readonly OrderTab[];

/** The list as the page reads it, or signed out between the guard and the data. */
export type OrderListRead = { kind: "list"; list: OrderList } | { kind: "signedOut" };

/** `GET /v1/orders?status=` (story 07-05) through a client that speaks for the visitor. Throws when the API fails. */
export async function readOrders(client: ApiClient, tab: OrderTab = "all"): Promise<OrderListRead> {
  const { data, response } = await client.GET("/v1/orders", { params: { query: { status: tab } }, cache: "no-store" });
  if (response.status === 401) return { kind: "signedOut" };
  if (!data) throw new Error(`GET /v1/orders failed with status ${response.status}`);
  return { kind: "list", list: data };
}

/** The tab of `/orders?status=`: one of ours, else « Toutes ». */
export function orderTabOf(raw: string | string[] | undefined): OrderTab {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return (ORDER_LIST_TABS as readonly string[]).includes(value ?? "") ? (value as OrderTab) : "all";
}

/**
 * Why a call from the browser did not do what was asked: `signedOut`, `refused` (a 404 or 409
 * whose French `message` the API wrote, with its `code`), `failed` (network, server).
 */
export type OrderFailure = { ok: false; error: "signedOut" } | { ok: false; error: "refused"; code: string; message: string } | { ok: false; error: "failed" };

async function answer<T>(res: Response): Promise<{ ok: true; data: T } | OrderFailure> {
  if (res.status === 401) return { ok: false, error: "signedOut" };
  try {
    const body = (await res.json()) as T & { error?: { code?: unknown; message?: unknown } };
    if (res.ok) return { ok: true, data: body };
    if ((res.status === 404 || res.status === 409) && typeof body.error?.code === "string" && typeof body.error.message === "string")
      return { ok: false, error: "refused", code: body.error.code, message: body.error.message };
  } catch {
    // Not JSON: a plain failure.
  }
  return { ok: false, error: "failed" };
}

async function call<T>(path: string, init: RequestInit, send: typeof fetch): Promise<{ ok: true; data: T } | OrderFailure> {
  try {
    return await answer<T>(await fetchWithSession(path, { credentials: "same-origin", ...init }, send));
  } catch {
    return { ok: false, error: "failed" };
  }
}

/** The next page of a tab, from the browser (its `nextCursor`), or the first page of another tab. */
export function fetchOrders(tab: OrderTab, cursor: string | null, send: typeof fetch = fetch) {
  const query = new URLSearchParams({ status: tab, ...(cursor ? { cursor } : {}) });
  return call<OrderList>(`/api/v1/orders?${query}`, { cache: "no-store" }, send);
}

/** « Annuler la commande »: `POST /v1/orders/{ref}/cancel`, the order as it now is. */
export function cancelOrder(ref: string, send: typeof fetch = fetch) {
  return call<Order>(`/api/v1/orders/${encodeURIComponent(ref)}/cancel`, { method: "POST" }, send);
}

/**
 * « Obtenir un nouveau code » (story 09-03): `POST /v1/orders/{ref}/handover-code/renew`, the order
 * with its new code (the old one stops working at once). Refused with 409 past the 3rd renewal
 * (`HANDOVER_CODE_RENEW_LIMIT`) or once the order no longer awaits its handover (`ORDER_NOT_READY`).
 */
export function renewHandoverCode(ref: string, send: typeof fetch = fetch) {
  return call<Order>(`/api/v1/orders/${encodeURIComponent(ref)}/handover-code/renew`, { method: "POST" }, send);
}

/** « Remettre dans le panier »: `POST /v1/orders/{ref}/back-to-cart`, what went back and what did not. */
export function orderBackToCart(ref: string, send: typeof fetch = fetch) {
  return call<BackToCart>(`/api/v1/orders/${encodeURIComponent(ref)}/back-to-cart`, { method: "POST" }, send);
}

/** The status a row and an order's page show: « Prête » says delivery or pickup (story 07-05). */
export function statusKey(order: { status: Order["status"]; mode: Order["mode"] }): string {
  if (order.status !== "READY_FOR_HANDOVER") return order.status;
  return order.mode === "CUSTOMER_PICKUP" ? "READY_FOR_HANDOVER_PICKUP" : "READY_FOR_HANDOVER_DELIVERY";
}

/** The two ways a buyer receives books (owner's decision of 12/12/2026): delivery or pickup, never who delivers. */
export function receiveKey(mode: Order["mode"]): "delivery" | "pickup" {
  return mode === "CUSTOMER_PICKUP" ? "pickup" : "delivery";
}
