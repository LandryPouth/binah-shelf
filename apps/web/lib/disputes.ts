import type { ApiClient, components } from "@binah/openapi-client";
import { DISPUTE_REASONS, DISPUTE_RULES, type DisputeReason, disputeTextFits } from "@binah/shared";
import { fetchWithSession } from "./session-client";
import { type ContactError, refusedContact } from "./seller-listings";

export type DisputeView = components["schemas"]["DisputeViewDto"];
export type DisputeDetail = components["schemas"]["DisputeDetailDto"];
export type DisputeEntry = components["schemas"]["DisputeEntryDto"];
export type DisputeItem = components["schemas"]["DisputeItemDto"];
export type DisagreeReason = components["schemas"]["DisputeDisagreeReason"];
/** Whose page: the reader's order (`/v1/orders/…`) or the shop's parcel (`/v1/seller/orders/…`). */
export type DisputeSide = "reader" | "shop";

export type DisputeRead = { kind: "view"; view: DisputeView } | { kind: "signedOut" } | { kind: "none" };

/**
 * The order's dispute as its party reads it (story 09-04), with the visitor's cookies: the reasons
 * the reader may open now, the books, the latest dispute and its thread. `none` when the order is not
 * theirs (404) or the shop is not approved (403): the page then shows no dispute at all.
 */
export async function readDispute(client: ApiClient, ref: string, side: DisputeSide): Promise<DisputeRead> {
  const { data, response } =
    side === "reader"
      ? await client.GET("/v1/orders/{ref}/dispute", { params: { path: { ref } }, cache: "no-store" })
      : await client.GET("/v1/seller/orders/{ref}/dispute", { params: { path: { ref } }, cache: "no-store" });
  if (response.status === 401) return { kind: "signedOut" };
  if (response.status === 403 || response.status === 404) return { kind: "none" };
  if (!data) throw new Error(`GET dispute of ${ref} failed with status ${response.status}`);
  return { kind: "view", view: data };
}

/** Whether the dispute still waits for its parties (not settled, nor decided by Binah Shelf). */
export function disputeIsOpen(dispute: Pick<DisputeDetail, "status"> | null): boolean {
  return dispute !== null && (dispute.status === "OPEN" || dispute.status === "SHOP_ANSWERED" || dispute.status === "ESCALATED");
}

/** How many photos the reason asks (rule R4): 0 for the reasons whose proof is a fact. */
export const photosNeeded = (reason: DisputeReason): number => DISPUTE_REASONS[reason].photos.min;
/** The reason is about the whole order: the reader ticks no book. */
export const allItemsOf = (reason: DisputeReason): boolean => DISPUTE_REASONS[reason].allItems;
export const DISPUTE_PHOTOS_MAX = DISPUTE_RULES.photosMax;
export { disputeTextFits };

/**
 * A write's answer: the view as it now is, or why not. `contact`: the 14-02 guard refused a phone,
 * a link or an e-mail in the text (said with `disputes.contact.<reason>`); `code`: an API code the
 * `errors` catalogue says.
 */
export type DisputeOutcome =
  | { ok: true; view: DisputeView }
  | { ok: false; signedOut?: boolean; contact?: ContactError; code?: string };

async function write(path: string, body: unknown, send: typeof fetch): Promise<DisputeOutcome> {
  try {
    const res = await fetchWithSession(
      `/api${path}`,
      { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) },
      send,
    );
    if (res.status === 401) return { ok: false, signedOut: true };
    const answer = (await res.json().catch(() => null)) as (DisputeView & { error?: { code?: unknown; details?: unknown } }) | null;
    if (res.ok && answer) return { ok: true, view: answer };
    const contact = refusedContact(answer?.error?.details, "text");
    if (contact) return { ok: false, contact };
    const code = answer?.error?.code;
    return { ok: false, code: typeof code === "string" ? code : undefined };
  } catch {
    return { ok: false };
  }
}

const base = (side: DisputeSide, ref: string) => `${side === "reader" ? "/v1/orders" : "/v1/seller/orders"}/${encodeURIComponent(ref)}/dispute`;

export type OpenDispute = { reason: DisputeReason; text: string; itemIds?: string[]; photoIds?: string[] };

/** « Envoyer » (the reader): `POST /v1/orders/{ref}/dispute`. */
export function openDispute(ref: string, body: OpenDispute, send: typeof fetch = fetch) {
  return write(base("reader", ref), body, send);
}

/** « Répondre » (either party): a message, with photos. The shop's first one answers the dispute. */
export function sendDisputeMessage(side: DisputeSide, ref: string, body: { text: string; photoIds?: string[] }, send: typeof fetch = fetch) {
  return write(`${base(side, ref)}/messages`, body, send);
}

/** « Marquer comme résolu »: the shop proposes, the reader settles (no refund). */
export function resolveDispute(side: DisputeSide, ref: string, send: typeof fetch = fetch) {
  return write(`${base(side, ref)}/resolve`, {}, send);
}

/** « Demander l'aide de Binah Shelf », from 24 h after the opening. */
export function escalateDispute(side: DisputeSide, ref: string, send: typeof fetch = fetch) {
  return write(`${base(side, ref)}/escalate`, {}, send);
}

/** « Rembourser » (the shop): every line, or the ticked books of the dispute. The call moves no money: the refunds job then does (story 08-07). */
export function refundDispute(ref: string, itemIds: string[], send: typeof fetch = fetch) {
  return write(`${base("shop", ref)}/refund`, { itemIds }, send);
}

/** « Je ne suis pas d'accord » (the shop): a reason and a text. */
export function disagreeDispute(ref: string, body: { reason: DisagreeReason; text: string; photoIds?: string[] }, send: typeof fetch = fetch) {
  return write(`${base("shop", ref)}/disagree`, body, send);
}
