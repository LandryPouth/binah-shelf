import type { StockHistoryLine, StockHistoryPage } from "@binah/openapi-client";
import { fetchWithSession } from "./session-client";

/**
 * The stock history on « Mes livres » (story 05-03, board Vendeur-stock `.mv`): the shop's lines or
 * one book's, 20 a page from the API, newest first. The API sends codes; the web words them.
 */

/** Times are read in Cameroon, as everywhere in the seller space. */
export const TIME_ZONE = "Africa/Douala";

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

const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const clock = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const shortDate = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, day: "numeric", month: "short" });
const shortDateYear = new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, day: "numeric", month: "short", year: "numeric" });

/** When a line happened, as the board writes it: « 10:42 » today, « hier », then « 3 déc. » (the year only when it is not this one). */
export type When = { kind: "today"; text: string } | { kind: "yesterday" } | { kind: "date"; text: string };

export function whenOf(iso: string, now: Date = new Date()): When {
  const at = new Date(iso);
  const day = dayKey.format(at);
  if (day === dayKey.format(now)) return { kind: "today", text: clock.format(at) };
  // Cameroon keeps UTC+1 all year: 24 hours earlier is always the day before.
  if (day === dayKey.format(new Date(now.getTime() - 86_400_000))) return { kind: "yesterday" };
  const sameYear = day.slice(0, 4) === dayKey.format(now).slice(0, 4);
  return { kind: "date", text: (sameYear ? shortDate : shortDateYear).format(at) };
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
