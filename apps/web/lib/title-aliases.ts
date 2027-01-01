import type { TitleCandidates } from "@binah/openapi-client";
import { adminGateRefusal, fetchWithSession } from "./session-client";

export type RemoveTitleAliasOutcome = { ok: true } | { ok: false; error: "signedOut" | "secondFactor" | "failed" };

/**
 * « Retirer ce titre » (story 15-03), an admin on a book page: `DELETE /v1/admin/title-aliases/:id`
 * through the site's own origin. The API checks the role and journals it; a title already gone
 * (404 `ALIAS_NOT_FOUND`) is as good as removed. The guichet's gate (story 10-07) answers the unknown
 * route's 404 to a session that ended and 403 `SECOND_FACTOR_REQUIRED` after 12 hours: never « removed »
 * then (review 1).
 */
export async function removeTitleAlias(id: string, send: typeof fetch = fetch): Promise<RemoveTitleAliasOutcome> {
  try {
    const res = await fetchWithSession(`/api/v1/admin/title-aliases/${encodeURIComponent(id)}`, { method: "DELETE", credentials: "same-origin" }, send);
    if (res.ok) return { ok: true };
    const refusal = await adminGateRefusal(res);
    if (refusal) return { ok: false, error: refusal };
    if (res.status === 404 && (await aliasGone(res))) return { ok: true };
    return { ok: false, error: "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}

async function aliasGone(res: Response): Promise<boolean> {
  const body = (await res.clone().json().catch(() => null)) as { error?: { code?: string } } | null;
  return body?.error?.code === "ALIAS_NOT_FOUND";
}

export type TitleCandidatesOutcome = { ok: true; list: TitleCandidates } | { ok: false; error: "signedOut" | "secondFactor" | "failed" };

/**
 * The list of « Réunir avec un autre titre » (story 15-16): `GET /v1/admin/title-links/candidates`,
 * the books by the same author in the other language, behind the guichet's gate.
 */
export async function readTitleCandidates(slug: string, send: typeof fetch = fetch): Promise<TitleCandidatesOutcome> {
  try {
    const res = await fetchWithSession(`/api/v1/admin/title-links/candidates?slug=${encodeURIComponent(slug)}`, { credentials: "same-origin" }, send);
    if (res.ok) return { ok: true, list: (await res.json()) as TitleCandidates };
    return { ok: false, error: (await adminGateRefusal(res)) ?? "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}

export type JoinTitlesOutcome = { ok: true } | { ok: false; error: "signedOut" | "secondFactor" | "refused" | "failed" };

/**
 * « Réunir » (story 15-16): `POST /v1/admin/title-links`. `refused`: the two cannot be joined (409),
 * or a book is gone (404 `BOOK_NOT_FOUND`): the list is then read again.
 */
export async function joinTitles(slug: string, otherSlug: string, send: typeof fetch = fetch): Promise<JoinTitlesOutcome> {
  try {
    const res = await fetchWithSession(
      "/api/v1/admin/title-links",
      { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug, otherSlug }) },
      send,
    );
    if (res.ok) return { ok: true };
    const gate = await adminGateRefusal(res);
    if (gate) return { ok: false, error: gate };
    return { ok: false, error: res.status === 409 || res.status === 404 ? "refused" : "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}
