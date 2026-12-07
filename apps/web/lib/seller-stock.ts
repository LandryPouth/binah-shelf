import type { StockCorrection, StockReason } from "@binah/openapi-client";
import { charLength, LISTING_TEXT_FORBIDDEN, STOCK_RULES, stockReasonsFor, tidyListingText } from "@binah/shared";
import { fetchWithSession } from "./session-client";

/**
 * « Corriger un stock » (story 05-01, boards Vendeur-stock and Vendeur-stock-mobile): the stepper
 * stages a target, the panel asks why, then one movement holds the whole change. The API decides
 * (the conditional update, the reason's sign, the bounds); these checks only spare a request.
 */

/** A staged correction: the copy, the quantity the seller saw, the quantity asked. */
export type StagedStock = { listingId: string; title: string; from: number; to: number };

/** The target after one more tap of − (`-1`) or + (`1`), kept within 0–999. */
export const stepTarget = (target: number, step: -1 | 1) => Math.min(STOCK_RULES.quantityMax, Math.max(STOCK_RULES.quantityMin, target + step));

/** The reasons the panel offers for a staged change, in the board's order; none when nothing changes. */
export const reasonsFor = (staged: Pick<StagedStock, "from" | "to">) => stockReasonsFor(staged.to - staged.from) as StockReason[];

export type StockErrors = { reason?: true; note?: true };

/** What the form checks before sending: a reason of the change's sign, a note within its rules. */
export function checkCorrection(staged: StagedStock, reason: StockReason | null, note: string): StockErrors {
  const errors: StockErrors = {};
  if (!reason || !reasonsFor(staged).includes(reason)) errors.reason = true;
  const text = tidyListingText(note);
  if (text && (charLength(text) > STOCK_RULES.noteMax || LISTING_TEXT_FORBIDDEN.test(text))) errors.note = true;
  return errors;
}

export type StockFailure = "changed" | "gone" | "notApproved" | "rateLimited" | "failed";
export type StockOutcome =
  | { ok: true; correction: StockCorrection }
  | { ok: false; signedOut?: true; errors?: StockErrors; form?: StockFailure; reserved?: number };

/** « Enregistrer le mouvement »: `POST /api/v1/seller/listings/{id}/stock-movements`, through the site's own origin. */
export async function saveCorrection(staged: StagedStock, reason: StockReason | null, note: string, send: typeof fetch = fetch): Promise<StockOutcome> {
  const errors = checkCorrection(staged, reason, note);
  if (Object.keys(errors).length) return { ok: false, errors };
  const text = tidyListingText(note);
  const body = { delta: staged.to - staged.from, reason, expectedQuantity: staged.from, ...(text && { note: text }) };
  let res: Response;
  try {
    res = await fetchWithSession(
      `/api/v1/seller/listings/${encodeURIComponent(staged.listingId)}/stock-movements`,
      { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
      send,
    );
  } catch {
    return { ok: false, form: "failed" };
  }
  if (res.ok) return { ok: true, correction: (await res.json()) as StockCorrection };
  if (res.status === 401) return { ok: false, signedOut: true };
  if (res.status === 429) return { ok: false, form: "rateLimited" };
  if (res.status === 403) return { ok: false, form: "notApproved" };
  const error = ((await res.json().catch(() => ({}))) as { error?: { code?: string; details?: { reservedQuantity?: unknown } } }).error;
  const code = error?.code;
  if (code === "STOCK_CHANGED") return { ok: false, form: "changed" };
  // Story 05-02: a checkout holds copies the change would take away (« n exemplaire(s) réservé(s) »).
  if (code === "STOCK_RESERVED") {
    const held = error?.details?.reservedQuantity;
    return typeof held === "number" ? { ok: false, reserved: held } : { ok: false, form: "changed" };
  }
  if (code === "LISTING_NOT_FOUND") return { ok: false, form: "gone" };
  return { ok: false, form: "failed" };
}
