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
