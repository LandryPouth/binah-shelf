import type { ApiClient, OwnerPayoutNumber, PayablePayoutNumber } from "@binah/openapi-client";
import { ADMIN_REFUSALS, fetchWithSession, refusedByAdminGate } from "./session-client";

/**
 * « Versements » of the guichet (story 08-05): the payout numbers a shop could not confirm alone,
 * the admin's decision, and the block of a number paid or about to be. The read is `@Roles('ADMIN')` with the visitor's cookies (the layout's
 * gate is UX only, RULES.md); the API checks again every rule checked here.
 */

/** `GET /v1/admin/payout-numbers`, server side: empty when the desk's gate refused (story 10-07). */
export async function getOwnerPayoutNumbers(client: ApiClient): Promise<OwnerPayoutNumber[]> {
  const { data, response } = await client.GET("/v1/admin/payout-numbers", { cache: "no-store" });
  if (ADMIN_REFUSALS.has(response.status)) return [];
  if (!data) throw new Error(`GET /v1/admin/payout-numbers failed with status ${response.status}`);
  return data.items;
}

/** The reason's bounds, as the API checks them. */
export const PAYOUT_REASON_MIN = 10;
export const PAYOUT_REASON_MAX = 500;

const tidy = (value: string) => value.trim().replace(/\s+/g, " ");

/** Whether `value` may be sent as the decision's reason (10 to 500 characters once tidied, as the API counts). */
export function payoutReasonFits(value: string): boolean {
  const length = Array.from(tidy(value)).length;
  return length >= PAYOUT_REASON_MIN && length <= PAYOUT_REASON_MAX;
}

/** Keys of `adminDesk.payouts.errors`. */
export type PayoutDecisionError = "refused" | "alreadyDecided" | "moved" | "ownShop" | "notApproved" | "invalid" | "failed";

const ERRORS: Record<string, PayoutDecisionError> = {
  PAYOUT_NUMBER_ALREADY_DECIDED: "alreadyDecided",
  PAYOUT_NUMBER_STALE: "moved",
  PAYOUT_NUMBER_NOT_FOUND: "moved",
  OWN_SHOP: "ownShop",
  SHOP_NOT_APPROVED: "notApproved",
  VALIDATION_FAILED: "invalid",
};

/** « Confirmer » or « Refuser », from the browser: `POST /v1/admin/payout-numbers/{id}/decision`. */
export async function decidePayoutNumber(id: string, confirm: boolean, reason: string, send: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; error: PayoutDecisionError }> {
  let res: Response;
  try {
    res = await fetchWithSession(
      `/api/v1/admin/payout-numbers/${encodeURIComponent(id)}/decision`,
      { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm, reason: tidy(reason) }) },
      send,
    );
  } catch {
    return { ok: false, error: "failed" };
  }
  if (res.ok) return { ok: true };
  if (await refusedByAdminGate(res)) return { ok: false, error: "refused" };
  const code = ((await res.json().catch(() => ({}))) as { error?: { code?: string } }).error?.code;
  return { ok: false, error: (code && ERRORS[code]) || "failed" };
}

/** The most shops one read names (the API's bound). */
const PAYABLE_PAGE = 100;

export type PayableOutcome = { ok: true; items: PayablePayoutNumber[] } | { ok: false; error: "refused" | "failed" };

/** The numbers of these shops that are paid or about to be: `GET /v1/admin/payout-numbers/payable`. */
export async function fetchPayableNumbers(storeIds: string[], send: typeof fetch = fetch): Promise<PayableOutcome> {
  const items: PayablePayoutNumber[] = [];
  for (let start = 0; start < storeIds.length; start += PAYABLE_PAGE) {
    const query = new URLSearchParams(storeIds.slice(start, start + PAYABLE_PAGE).map((id) => ["storeId", id]));
    let res: Response;
    try {
      res = await fetchWithSession(`/api/v1/admin/payout-numbers/payable?${query}`, { credentials: "same-origin", cache: "no-store" }, send);
    } catch {
      return { ok: false, error: "failed" };
    }
    if (!res.ok) return { ok: false, error: (await refusedByAdminGate(res)) ? "refused" : "failed" };
    items.push(...((await res.json()) as { items: PayablePayoutNumber[] }).items);
  }
  return { ok: true, items };
}

/** « Bloquer le numéro », with its reason: `POST /v1/admin/payout-numbers/{id}/block`. */
export async function blockPayoutNumber(id: string, reason: string, send: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; error: "refused" | "moved" | "failed" }> {
  let res: Response;
  try {
    res = await fetchWithSession(
      `/api/v1/admin/payout-numbers/${encodeURIComponent(id)}/block`,
      { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: tidy(reason) }) },
      send,
    );
  } catch {
    return { ok: false, error: "failed" };
  }
  if (res.ok) return { ok: true };
  if (await refusedByAdminGate(res)) return { ok: false, error: "refused" };
  const code = ((await res.json().catch(() => ({}))) as { error?: { code?: string } }).error?.code;
  return { ok: false, error: code && ERRORS[code] === "moved" ? "moved" : "failed" };
}
