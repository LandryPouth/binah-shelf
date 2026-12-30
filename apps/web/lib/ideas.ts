import { IDEA_RULES, ideaTextFits, tidyIdeaText } from "@binah/shared";
import type { ApiClient, IdeaList } from "@binah/openapi-client";
import { ADMIN_REFUSALS, fetchWithSession, refusedByAdminGate, refusedForTerms } from "./session-client";

/**
 * « Une idée ? » of the help page and the desk's « Idées » (story 10-01). The text rule is the
 * shared one (`@binah/shared` ideas.ts), which the API keeps a copy of and checks again.
 */
export { IDEA_RULES, ideaTextFits, tidyIdeaText };

/** Why a sending failed: signed out (the sign-in modal opens), the 5 a day (`IDEA_LIMIT`), a refused text, anything else. */
export type IdeaSendError = "signedOut" | "IDEA_LIMIT" | "invalid" | "terms" | "failed";
export type IdeaSendOutcome = { ok: true } | { ok: false; error: IdeaSendError };

/** Sends an idea from `page` (the path on screen, without the language), browser side. */
export async function sendIdea(text: string, page: string, send: typeof fetch = fetch): Promise<IdeaSendOutcome> {
  try {
    const res = await fetchWithSession(
      "/api/v1/ideas",
      { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: tidyIdeaText(text), page }) },
      send,
    );
    if (res.ok) return { ok: true };
    if (res.status === 401) return { ok: false, error: "signedOut" };
    // Only the per-account cap is « 5 idées par jour »; the per-address 429 is a plain « try again ».
    if (res.status === 429) return { ok: false, error: (await limitOf(res)) === "perUserIdea" ? "IDEA_LIMIT" : "failed" };
    if (res.status === 400) return { ok: false, error: "invalid" };
    if (await refusedForTerms(res)) return { ok: false, error: "terms" };
    return { ok: false, error: "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}

/** The per-account limit a 429 names (`error.details.limit`), if any. */
async function limitOf(res: Response): Promise<string | undefined> {
  try {
    const body = (await res.json()) as { error?: { details?: { limit?: unknown } } };
    const limit = body.error?.details?.limit;
    return typeof limit === "string" ? limit : undefined;
  } catch {
    return undefined;
  }
}

export type IdeaListRead = { kind: "refused" } | { kind: "ready"; list: IdeaList };

/** The desk's ideas, from `@Roles('ADMIN')` with the visitor's cookies (server side): every unread one, then the latest read. */
export async function getIdeas(client: ApiClient): Promise<IdeaListRead> {
  const { data, response } = await client.GET("/v1/admin/ideas", { params: { query: { state: "all" } }, cache: "no-store" });
  // Refused (story 10-07): the layout's gate shows the 404 or the code screen.
  if (ADMIN_REFUSALS.has(response.status)) return { kind: "refused" };
  if (!data) throw new Error(`GET /v1/admin/ideas failed with status ${response.status}`);
  return { kind: "ready", list: data };
}

export type MarkReadOutcome = { ok: true } | { ok: false; error: "signedOut" | "IDEA_NOT_FOUND" | "failed" };

/** « Marquer lue », browser side; marking twice is fine (204 again). */
export async function markIdeaRead(id: string, send: typeof fetch = fetch): Promise<MarkReadOutcome> {
  try {
    const res = await fetchWithSession(`/api/v1/admin/ideas/${encodeURIComponent(id)}/read`, { method: "POST", credentials: "same-origin" }, send);
    if (res.ok) return { ok: true };
    if (await refusedByAdminGate(res)) return { ok: false, error: "signedOut" };
    if (res.status === 404) return { ok: false, error: "IDEA_NOT_FOUND" };
    return { ok: false, error: "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}
