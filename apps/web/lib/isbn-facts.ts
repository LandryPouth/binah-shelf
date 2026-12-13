import type { BookFacts, FactName, FactsOrigin, IsbnFactsLookup } from "@binah/openapi-client";
import type { BookField, BookValues } from "./book-fields";
import { fetchWithSession } from "./session-client";

/**
 * « L'ISBN d'abord » (story 15-07), browser side: the lookup by ISBN, the facts it locks, and
 * « Signaler une erreur ». Through the site's own origin. The lock here is UX: the API holds the
 * same facts on every write (409 `ISBN_OTHER_BOOK`, the source's facts kept).
 */

export type IsbnLookupStatus = IsbnFactsLookup["status"];
/** What the draft keeps of a lookup: reopened elsewhere, the same locks without asking again. */
export type KeptLookup = { status: IsbnLookupStatus; source: FactsOrigin | null };

/** A fact's field in the form. */
export const FACT_FIELDS: Record<FactName, BookField> = {
  title: "title",
  author: "author",
  publisher: "publisher",
  publishedYear: "year",
  pages: "pages",
  language: "language",
};
export const FACT_NAMES = Object.keys(FACT_FIELDS) as FactName[];

/** The lookup's answer for `isbn` (`GET /v1/seller/editions/by-isbn`); a failure other than a refusal is UNKNOWN. */
export async function lookUpIsbn(isbn: string, signal?: AbortSignal, send: typeof fetch = fetch): Promise<IsbnFactsLookup | { status: "INVALID" } | { status: "NOT_APPROVED" }> {
  const unknown: IsbnFactsLookup = { isbn13: isbn, status: "UNKNOWN", source: null, edition: null, facts: null, locked: [] };
  try {
    const res = await fetchWithSession(`/api/v1/seller/editions/by-isbn?isbn=${encodeURIComponent(isbn)}`, { credentials: "same-origin", signal }, send);
    if (res.status === 400) return { status: "INVALID" };
    if (res.status === 403) return { status: "NOT_APPROVED" };
    if (!res.ok) return unknown;
    return (await res.json()) as IsbnFactsLookup;
  } catch (error) {
    if (signal?.aborted) throw error;
    return unknown;
  }
}

/** The book values a lookup's facts fill (the ISBN and the rayon stay the seller's). */
export function valuesOfFacts(facts: BookFacts): Partial<BookValues> {
  return {
    title: facts.title ?? "",
    author: facts.author ?? "",
    publisher: facts.publisher ?? "",
    year: facts.publishedYear === null ? "" : String(facts.publishedYear),
    pages: facts.pages === null ? "" : String(facts.pages),
    language: facts.language,
  };
}

/** Whether the lookup kept by the draft locks the facts filled. */
export const locks = (kept: KeptLookup | null) => kept?.status === "CATALOGUE" || kept?.status === "FOUND";

/** The form's fields locked: each fact with a value, while a lookup locks them (read again from the values on reopening). */
export function lockedFields(kept: KeptLookup | null, values: BookValues): Set<BookField> {
  if (!locks(kept)) return new Set();
  const has = (field: BookField) => {
    const value = values[field as keyof BookValues];
    return typeof value === "string" ? value.trim() !== "" : value !== null;
  };
  return new Set(Object.values(FACT_FIELDS).filter(has));
}

/** The facts the form holds, as a lookup would name them (« Qu'est-ce qui est faux ? » lists those with a value). */
export function factsShown(values: BookValues): FactName[] {
  return FACT_NAMES.filter((name) => {
    const value = values[FACT_FIELDS[name] as keyof BookValues];
    return typeof value === "string" ? value.trim() !== "" : value !== null;
  });
}

export type ReportOutcome = { ok: true } | { ok: false; error: "contact" | "limit" | "signedOut" | "failed"; reason?: string };

/** « Signaler une erreur » (`POST /v1/seller/isbn-facts/:isbn/reports`): 201 the first time, 200 again. */
export async function reportFacts(isbn: string, fields: FactName[], note: string, send: typeof fetch = fetch): Promise<ReportOutcome> {
  try {
    const text = note.trim();
    const res = await fetchWithSession(
      `/api/v1/seller/isbn-facts/${encodeURIComponent(isbn)}/reports`,
      { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ fields, ...(text && { note: text }) }) },
      send,
    );
    if (res.ok) return { ok: true };
    if (res.status === 401) return { ok: false, error: "signedOut" };
    if (res.status === 429) return { ok: false, error: "limit" };
    if (res.status === 400) {
      const body = (await res.json().catch(() => null)) as { error?: { details?: Array<{ field?: string; rules?: string[] }> } } | null;
      const rule = body?.error?.details?.find((detail) => detail.field === "note")?.rules?.find((r) => r.startsWith("TEXT_CONTAINS_"));
      if (rule) return { ok: false, error: "contact", reason: rule.slice("TEXT_CONTAINS_".length).toLowerCase() };
    }
    return { ok: false, error: "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}
