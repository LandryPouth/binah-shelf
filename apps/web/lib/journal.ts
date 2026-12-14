import type { ApiClient, JournalKind, JournalPage } from "@binah/openapi-client";
import { AUDIT_KIND_NAMES, type AuditKind } from "@binah/shared";
import { ADMIN_REFUSALS, fetchWithSession, refusedByAdminGate } from "./session-client";

/** The owner's « Journal » (story 10-02): who did what, when, why, before and after. */
export type JournalFilter = "all" | AuditKind;

/** The chip the URL's `?kind=` names; anything else is « Tout ». */
export function journalFilter(kind: string | null | undefined): JournalFilter {
  return (AUDIT_KIND_NAMES as readonly string[]).includes(kind ?? "") ? (kind as AuditKind) : "all";
}

export type JournalRead = { kind: "refused" } | { kind: "ready"; page: JournalPage };

/**
 * The first page, from `@Roles('ADMIN')` with the visitor's cookies (server side). Refused (404 to anyone
 * but an admin, signed out included; 403 without the second factor, story 10-07): the layout's gate shows
 * the 404 or the code screen, so a refusal is an answer, not an error.
 */
export async function getJournal(client: ApiClient, filter: JournalFilter): Promise<JournalRead> {
  const query = filter === "all" ? {} : { kind: filter as JournalKind };
  const { data, response } = await client.GET("/v1/admin/journal", { params: { query }, cache: "no-store" });
  if (ADMIN_REFUSALS.has(response.status)) return { kind: "refused" };
  if (!data) throw new Error(`GET /v1/admin/journal failed with status ${response.status}`);
  return { kind: "ready", page: data };
}

export type OlderOutcome = { ok: true; page: JournalPage } | { ok: false; error: "signedOut" | "failed" };

/** « Plus ancien », browser side: the page after `cursor`, under the same chip. */
export async function getOlderJournal(filter: JournalFilter, cursor: string, send: typeof fetch = fetch): Promise<OlderOutcome> {
  const params = new URLSearchParams({ cursor });
  if (filter !== "all") params.set("kind", filter);
  try {
    const res = await fetchWithSession(`/api/v1/admin/journal?${params}`, { credentials: "same-origin", cache: "no-store" }, send);
    // The gate refused (session gone, not an admin, or the second factor's 12 hours over): a refresh brings it back.
    if (await refusedByAdminGate(res)) return { ok: false, error: "signedOut" };
    if (!res.ok) return { ok: false, error: "failed" };
    return { ok: true, page: (await res.json()) as JournalPage };
  } catch {
    return { ok: false, error: "failed" };
  }
}
