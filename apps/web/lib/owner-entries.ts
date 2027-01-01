import type { ApiClient, ExpectedFee, OwnerEntries, OwnerEntryPreview } from "@binah/openapi-client";
import { ADMIN_REFUSALS, fetchWithSession, refusedByAdminGate } from "./session-client";

/*
 * « Frais et retraits » of the desk (story 08-16): what MMGate took and what the owner withdrew. Every
 * amount shown comes from the API: the page works none out, it only reads the one the owner types.
 */

export const ENTRY_AMOUNT_MAX = 100_000_000;
/** The most days one fee covers, and the days its form offers at least. */
export const FEE_DAYS = 92;

/** What the owner typed, in whole francs: « 3 000 », « 3000 » and, in English, « 3,000 »; anything else is null. */
export function readAmount(text: string, locale: string): number | null {
  const digits = text.replace(locale === "en" ? /[\s,]/g : /\s/g, "");
  const amount = /^\d{1,9}$/.test(digits) ? Number(digits) : 0;
  return amount >= 1 && amount <= ENTRY_AMOUNT_MAX ? amount : null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The days a fee may cover, newest first: `lastOverDay` and the ones before, 92 of them, or more to reach
 * `uncoveredSince`, the first day no fee covers, so an old hole can be recorded.
 */
export function feeDays(lastOverDay: string, uncoveredSince?: string | null): string[] {
  const last = Date.parse(`${lastOverDay}T00:00:00Z`);
  const toHole = uncoveredSince ? (last - Date.parse(`${uncoveredSince}T00:00:00Z`)) / DAY_MS + 1 : 0;
  return Array.from({ length: Math.max(FEE_DAYS, toHole) }, (_, i) => new Date(last - i * DAY_MS).toISOString().slice(0, 10));
}

export type OwnerEntriesRead = { kind: "refused" } | { kind: "ready"; entries: OwnerEntries };

/**
 * The first page, from `@Roles('ADMIN')` with the visitor's cookies (server side). Refused (404 to anyone
 * but an admin, 403 without the second factor, story 10-07): the layout's gate shows the 404 or the code screen.
 */
export async function getOwnerEntries(client: ApiClient): Promise<OwnerEntriesRead> {
  const { data, response } = await client.GET("/v1/admin/money/entries", { cache: "no-store" });
  if (ADMIN_REFUSALS.has(response.status)) return { kind: "refused" };
  if (!data) throw new Error(`GET /v1/admin/money/entries failed with status ${response.status}`);
  return { kind: "ready", entries: data };
}

/** A refusal of a write that changed nothing, with the amount its sentence says. */
export type EntryRefusal =
  | { code: "ABOVE_YOUR_SHARE" | "ABOVE_CASH" | "SAME_ENTRY_RECENTLY"; amountXaf: number }
  | { code: "PERIOD_OVERLAP" | "PERIOD_NOT_OVER" | "ENTRY_ID_TAKEN" | "ENTRY_ALREADY_UNDONE" };

/** `unanswered`: no answer, or a broken server's: the line may have been written, and a retry names it again. */
export type Failure = { ok: false; error: "signedOut" | "failed" | "unanswered" };
export type WriteOutcome = { ok: true; entries: OwnerEntries } | Failure | { ok: false; error: "refused"; refusal: EntryRefusal };

const AMOUNT_CODES = ["ABOVE_YOUR_SHARE", "ABOVE_CASH", "SAME_ENTRY_RECENTLY"] as const;
const PLAIN_CODES = ["PERIOD_OVERLAP", "PERIOD_NOT_OVER", "ENTRY_ID_TAKEN", "ENTRY_ALREADY_UNDONE"] as const;

async function refusalOf(res: Response): Promise<EntryRefusal | null> {
  const body = (await res.json().catch(() => null)) as { error?: { code?: string; details?: { amountXaf?: unknown } } } | null;
  const code = body?.error?.code;
  const amountXaf = body?.error?.details?.amountXaf;
  const withAmount = AMOUNT_CODES.find((known) => known === code);
  if (withAmount) return typeof amountXaf === "number" ? { code: withAmount, amountXaf } : null;
  const plain = PLAIN_CODES.find((known) => known === code);
  return plain ? { code: plain } : null;
}

async function read<T>(url: string, send: typeof fetch): Promise<{ ok: true; data: T } | Failure> {
  try {
    const res = await fetchWithSession(url, { credentials: "same-origin", cache: "no-store" }, send);
    // The gate refused (session gone, not an admin, or the second factor's 12 hours over): a refresh brings it back.
    if (await refusedByAdminGate(res)) return { ok: false, error: "signedOut" };
    if (!res.ok) return { ok: false, error: "failed" };
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, error: "failed" };
  }
}

async function write(url: string, body: object, send: typeof fetch): Promise<WriteOutcome> {
  try {
    const res = await fetchWithSession(url, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, send);
    if (res.ok) return { ok: true, entries: (await res.json()) as OwnerEntries };
    if (await refusedByAdminGate(res)) return { ok: false, error: "signedOut" };
    const refusal = res.status === 409 ? await refusalOf(res) : null;
    if (refusal) return { ok: false, error: "refused", refusal };
    return { ok: false, error: res.status >= 500 ? "unanswered" : "failed" };
  } catch {
    return { ok: false, error: "unanswered" };
  }
}

const ENTRIES = "/api/v1/admin/money/entries";

/** The first page again, or the one after `after` (browser side). */
export const readOwnerEntries = (after?: string, send: typeof fetch = fetch) => read<OwnerEntries>(after ? `${ENTRIES}?${new URLSearchParams({ after })}` : ENTRIES, send);

export type EntryDraft = { kind: "FEE" | "WITHDRAWAL"; amountXaf: number; periodFrom?: string; periodTo?: string };

/** What the confirmation shows: « à vous » before and after, and for a fee how it compares with the rates. */
export function previewEntry({ kind, amountXaf, periodFrom, periodTo }: EntryDraft, send: typeof fetch = fetch) {
  const query = new URLSearchParams({ kind, amountXaf: String(amountXaf), ...(periodFrom && periodTo ? { from: periodFrom, to: periodTo } : {}) });
  return read<OwnerEntryPreview>(`${ENTRIES}/preview?${query}`, send);
}

export const readExpectedFee = (from: string, to: string, send: typeof fetch = fetch) => read<ExpectedFee>(`/api/v1/admin/money/expected-fee?${new URLSearchParams({ from, to })}`, send);

/** `id` is chosen by the form before the first tap: sent again, the same entry is answered, never booked twice. */
export const recordEntry = (entry: EntryDraft & { id: string; reason: string; confirmed?: boolean }, send: typeof fetch = fetch) => write(ENTRIES, entry, send);

export const undoEntry = (entryId: string, undo: { id: string; reason: string }, send: typeof fetch = fetch) => write(`${ENTRIES}/${encodeURIComponent(entryId)}/undo`, undo, send);
