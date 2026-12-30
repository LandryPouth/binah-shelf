import type { EditionCover } from "@binah/openapi-client";
import { adminGateRefusal, fetchWithSession } from "./session-client";

/**
 * The covers of editions (story 15-01, 15-08), browser side: the seller's lookup by ISBN for the
 * listing form, its polling while the cover is fetched in the background, and the admin's removal
 * from the book page. All through the site's own origin.
 */

/**
 * What the form knows of the edition's cover: still asking, the API's answer, or LATER (story
 * 15-08: PENDING for 3 minutes, the studio stops asking).
 */
export type CoverLookup = { status: "LOADING" } | { status: "LATER" } | EditionCover;

const UNKNOWN: EditionCover = { status: "UNKNOWN", url: null, previewUrl: null };

/** The API's answer, or null when it could not be asked (offline, a proxy error, a 5xx); 400: NONE. */
async function askCover(path: string, isbn: string, send: typeof fetch): Promise<EditionCover | null> {
  try {
    const res = await fetchWithSession(`/api/v1/seller/editions/${path}?isbn=${encodeURIComponent(isbn)}`, { credentials: "same-origin" }, send);
    if (res.status === 400) return { ...UNKNOWN, status: "NONE" };
    if (!res.ok) return null;
    return (await res.json()) as EditionCover;
  } catch {
    return null;
  }
}

/** The edition's cover for the ISBN `isbn` (`GET /v1/seller/editions/cover`, which may queue a fetch); any failure: UNKNOWN. */
export async function lookUpCover(isbn: string, send: typeof fetch = fetch): Promise<EditionCover> {
  return (await askCover("cover", isbn, send)) ?? UNKNOWN;
}

/**
 * « Réessayer »: the lookup again, which queues the fetch. After a failed fetch it still answers
 * UNKNOWN that once (the server says the failure, story 15-08 Decisions): the state then tells
 * whether the fetch is on its way (PENDING) or nothing was queued (UNKNOWN). When the state cannot
 * be asked, the answer stays UNKNOWN whatever was queued.
 */
export async function retryCover(isbn: string, send: typeof fetch = fetch): Promise<EditionCover> {
  const answer = await lookUpCover(isbn, send);
  return answer.status === "UNKNOWN" ? ((await coverState(isbn, send)) ?? answer) : answer;
}

/**
 * Where a cover being fetched stands (`GET /v1/seller/editions/cover/state`, never queues); null
 * when it could not be asked, so a passing network failure never ends the polling (story 15-08).
 */
export function coverState(isbn: string, send: typeof fetch = fetch): Promise<EditionCover | null> {
  return askCover("cover/state", isbn, send);
}

/** The image to show for a FOUND cover: the catalogue's (Cloudinary), else the held one through our own origin. */
export function coverImageOf(cover: EditionCover): string | null {
  if (cover.status !== "FOUND") return null;
  return cover.url ?? (cover.previewUrl ? `/api${cover.previewUrl}` : null);
}

export type RemoveCoverOutcome = { ok: true } | { ok: false; error: "signedOut" | "secondFactor" | "failed" };

/** « Retirer cette couverture » (`DELETE /v1/admin/editions/{id}/cover`): never looked up again. */
export async function removeCover(editionId: string, send: typeof fetch = fetch): Promise<RemoveCoverOutcome> {
  try {
    const res = await fetchWithSession(`/api/v1/admin/editions/${encodeURIComponent(editionId)}/cover`, { method: "DELETE", credentials: "same-origin" }, send);
    if (res.ok) return { ok: true };
    return { ok: false, error: (await adminGateRefusal(res)) ?? "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}
