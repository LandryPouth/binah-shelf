import type { StockHistoryLine, StockHistoryPage } from "@binah/openapi-client";
import { doualaDay, formatDateTime, formatTime } from "@binah/shared";
import { fetchWithSession } from "./session-client";

/**
 * The stock history on « Mes livres » (story 05-03, board Vendeur-stock `.mv`): the shop's lines or
 * one book's, 20 a page from the API, newest first. The API sends codes; the web words them.
 */

/** Lines « Derniers mouvements » shows in the side panel; « Voir tout » opens the rest. */
export const LATEST_LINES = 5;

/**
 * A page, or why not: `signedOut` (401), `refused` (403: a shop never approved, nothing to retry),
 * `badCursor` (400: the next page's cursor is no longer valid, read the list again from the start).
 */
export type HistoryOutcome = { ok: true; page: StockHistoryPage } | { ok: false; signedOut?: true; refused?: true; badCursor?: true };

/** One page: the shop's (`listingId` null) or one copy's, after `cursor`; through the site's own origin. */
export async function fetchHistory(listingId: string | null, cursor: string | null, send: typeof fetch = fetch): Promise<HistoryOutcome> {
  const path = listingId ? `/api/v1/seller/listings/${encodeURIComponent(listingId)}/stock-movements` : "/api/v1/seller/stock-movements";
  const url = cursor ? `${path}?cursor=${encodeURIComponent(cursor)}` : path;
  try {
    const res = await fetchWithSession(url, { credentials: "same-origin" }, send);
    if (res.ok) return { ok: true, page: (await res.json()) as StockHistoryPage };
    if (res.status === 401) return { ok: false, signedOut: true };
    if (res.status === 403) return { ok: false, refused: true };
    return res.status === 400 && cursor ? { ok: false, badCursor: true } : { ok: false };
  } catch {
    return { ok: false };
  }
}

/**
 * When a line happened: « 10:42 » today, « hier » / « yesterday », then the full date and time
 * (`formatDateTime`: « 3 déc. 2026, 11:00 », « 3 Dec 2026, 11:00 », story 12-03), at Douala's time.
 */
export type When = { kind: "today"; text: string } | { kind: "yesterday" } | { kind: "date"; text: string };

export function whenOf(iso: string, now: Date = new Date(), locale: string = "fr"): When {
  const day = doualaDay(iso);
  if (day === doualaDay(now)) return { kind: "today", text: formatTime(locale, iso) };
  // Cameroon keeps UTC+1 all year: 24 hours earlier is always the day before.
  if (day === doualaDay(new Date(now.getTime() - 86_400_000))) return { kind: "yesterday" };
  return { kind: "date", text: formatDateTime(locale, iso) };
}

/** « +4 », « −1 » (a true minus sign, as the board); null for 0 (a line that moves only what is held). */
export function signed(delta: number): string | null {
  if (delta === 0) return null;
  return delta > 0 ? `+${delta}` : `−${-delta}`;
}

/** Adds an older page to the lines already shown, never twice the same line (a correction may have pushed one down). */
export function appendPage(lines: StockHistoryLine[], page: StockHistoryLine[]): StockHistoryLine[] {
  const seen = new Set(lines.map((line) => line.id));
  return [...lines, ...page.filter((line) => !seen.has(line.id))];
}
