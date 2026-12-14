import type { EditionCover } from "@binah/openapi-client";
import { fetchWithSession, refusedByAdminGate } from "./session-client";

/**
 * The covers of editions (story 15-01), browser side: the seller's lookup by ISBN for the listing
 * form, and the admin's removal from the book page. Both through the site's own origin.
 */

/** What the form knows of the edition's cover: still asking, or the API's answer. */
export type CoverLookup = { status: "LOADING" } | EditionCover;

/** The edition's cover for the ISBN `isbn` (`GET /v1/seller/editions/cover`); any failure: UNKNOWN. */
export async function lookUpCover(isbn: string, send: typeof fetch = fetch): Promise<EditionCover> {
  try {
    const res = await fetchWithSession(`/api/v1/seller/editions/cover?isbn=${encodeURIComponent(isbn)}`, { credentials: "same-origin" }, send);
    if (!res.ok) return { status: res.status === 400 ? "NONE" : "UNKNOWN", url: null };
    return (await res.json()) as EditionCover;
  } catch {
    return { status: "UNKNOWN", url: null };
  }
}

export type RemoveCoverOutcome = { ok: true } | { ok: false; error: "signedOut" | "failed" };

/** « Retirer cette couverture » (`DELETE /v1/admin/editions/{id}/cover`): never looked up again. */
export async function removeCover(editionId: string, send: typeof fetch = fetch): Promise<RemoveCoverOutcome> {
  try {
    const res = await fetchWithSession(`/api/v1/admin/editions/${encodeURIComponent(editionId)}/cover`, { method: "DELETE", credentials: "same-origin" }, send);
    if (res.ok) return { ok: true };
    return { ok: false, error: (await refusedByAdminGate(res)) ? "signedOut" : "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}
