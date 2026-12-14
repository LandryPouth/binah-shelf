import type { EditionCover } from "@binah/openapi-client";
import { fetchWithSession } from "./session-client";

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

async function askCover(path: string, isbn: string, send: typeof fetch): Promise<EditionCover> {
  try {
    const res = await fetchWithSession(`/api/v1/seller/editions/${path}?isbn=${encodeURIComponent(isbn)}`, { credentials: "same-origin" }, send);
    if (!res.ok) return res.status === 400 ? { ...UNKNOWN, status: "NONE" } : UNKNOWN;
    return (await res.json()) as EditionCover;
  } catch {
    return UNKNOWN;
  }
}

/** The edition's cover for the ISBN `isbn` (`GET /v1/seller/editions/cover`, which may queue a fetch); any failure: UNKNOWN. */
export function lookUpCover(isbn: string, send: typeof fetch = fetch): Promise<EditionCover> {
  return askCover("cover", isbn, send);
}

/** Where a cover being fetched stands (`GET /v1/seller/editions/cover/state`, never queues); any failure: UNKNOWN. */
export function coverState(isbn: string, send: typeof fetch = fetch): Promise<EditionCover> {
  return askCover("cover/state", isbn, send);
}

/** The image to show for a FOUND cover: the catalogue's (Cloudinary), else the held one through our own origin. */
export function coverImageOf(cover: EditionCover): string | null {
  if (cover.status !== "FOUND") return null;
  return cover.url ?? (cover.previewUrl ? `/api${cover.previewUrl}` : null);
}

export type RemoveCoverOutcome = { ok: true } | { ok: false; error: "signedOut" | "failed" };

/** « Retirer cette couverture » (`DELETE /v1/admin/editions/{id}/cover`): never looked up again. */
export async function removeCover(editionId: string, send: typeof fetch = fetch): Promise<RemoveCoverOutcome> {
  try {
    const res = await fetchWithSession(`/api/v1/admin/editions/${encodeURIComponent(editionId)}/cover`, { method: "DELETE", credentials: "same-origin" }, send);
    if (res.status === 401) return { ok: false, error: "signedOut" };
    return res.ok ? { ok: true } : { ok: false, error: "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}
