import { REPORT_REASONS, REPORT_RULES, reportNoteFits, tidyReportNote, type ReportReason } from "@binah/shared";
import type { ApiClient, ReportedCopyList } from "@binah/openapi-client";
import { ADMIN_REFUSALS, fetchWithSession, refusedByAdminGate, refusedForTerms } from "./session-client";

/**
 * « Signaler » a copy on its book page and the guichet's « Signalement » rows (story 10-05). The
 * reasons and the note's rule are the shared ones (`@binah/shared` reports.ts), which the API keeps
 * a copy of and checks again.
 */
export { REPORT_REASONS, REPORT_RULES, reportNoteFits, tidyReportNote, type ReportReason };

/** Keys of `book.report.errors`; `signedOut` opens the sign-in modal instead. */
export type ReportSendError = "signedOut" | "REPORT_LIMIT" | "OWN_LISTING" | "LISTING_NOT_FOUND" | "invalid" | "terms" | "failed";
export type ReportSendOutcome = { ok: true } | { ok: false; error: ReportSendError };

/** The per-account limit or code an error body names. */
async function errorOf(res: Response): Promise<{ code?: string; limit?: string }> {
  try {
    const body = (await res.json()) as { error?: { code?: unknown; details?: { limit?: unknown } } };
    const code = body.error?.code;
    const limit = body.error?.details?.limit;
    return { code: typeof code === "string" ? code : undefined, limit: typeof limit === "string" ? limit : undefined };
  } catch {
    return {};
  }
}

/** Reports `listingId`, browser side. Sending it again answers the same (the reader's open report): a success. */
export async function sendReport(listingId: string, reason: ReportReason, note: string, send: typeof fetch = fetch): Promise<ReportSendOutcome> {
  const tidied = tidyReportNote(note);
  try {
    const res = await fetchWithSession(
      `/api/v1/listings/${encodeURIComponent(listingId)}/reports`,
      { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(tidied ? { reason, note: tidied } : { reason }) },
      send,
    );
    if (res.ok) return { ok: true };
    if (res.status === 401) return { ok: false, error: "signedOut" };
    if (res.status === 400) return { ok: false, error: "invalid" };
    // Only the per-account cap is « 10 signalements par jour »; the per-address 429 is a plain « try again ».
    if (res.status === 429) return { ok: false, error: (await errorOf(res)).limit === "perUserReport" ? "REPORT_LIMIT" : "failed" };
    if (res.status === 409) return { ok: false, error: "OWN_LISTING" };
    if (res.status === 404) return { ok: false, error: "LISTING_NOT_FOUND" };
    if (await refusedForTerms(res)) return { ok: false, error: "terms" };
    return { ok: false, error: "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}

export type ReportedCopiesRead = { kind: "refused" } | { kind: "ready"; list: ReportedCopyList };

/** The guichet's reported copies, from `@Roles('ADMIN')` with the visitor's cookies (server side). */
export async function getReportedCopies(client: ApiClient): Promise<ReportedCopiesRead> {
  const { data, response } = await client.GET("/v1/admin/reports", { cache: "no-store" });
  // Refused (story 10-07): the layout's gate shows the 404 or the code screen.
  if (ADMIN_REFUSALS.has(response.status)) return { kind: "refused" };
  if (!data) throw new Error(`GET /v1/admin/reports failed with status ${response.status}`);
  return { kind: "ready", list: data };
}

/** Keys of `adminDesk.reports.errors`; `gone`: no open report any more (closed meanwhile), the row is stale. */
export type ReportCloseError = "signedOut" | "gone" | "failed";
export type ReportCloseOutcome = { ok: true } | { ok: false; error: ReportCloseError };

async function close(listingId: string, action: "remove" | "dismiss", body: Record<string, string>, send: typeof fetch): Promise<ReportCloseOutcome> {
  try {
    const res = await fetchWithSession(
      `/api/v1/admin/reports/${encodeURIComponent(listingId)}/${action}`,
      { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
      send,
    );
    if (res.ok) return { ok: true };
    if (await refusedByAdminGate(res.clone())) return { ok: false, error: "signedOut" };
    if (res.status === 404) return { ok: false, error: "gone" };
    return { ok: false, error: "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}

/** « Retirer »: the copy removed (10-04) with `reason`, its reports closed with it. */
export const removeReportedCopy = (listingId: string, reason: string, send: typeof fetch = fetch) =>
  close(listingId, "remove", { reason: reason.trim().replace(/\s+/g, " ") }, send);
/** « Ignorer »: the reports closed, the copy stays as it is. */
export const dismissReports = (listingId: string, send: typeof fetch = fetch) => close(listingId, "dismiss", {}, send);
