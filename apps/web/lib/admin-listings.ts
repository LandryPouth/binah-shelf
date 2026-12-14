import type { AdminListingList, ApiClient } from "@binah/openapi-client";
import { LISTING_MODERATION_RULES } from "@binah/shared";
import { fetchWithSession } from "./session-client";

/**
 * The guichet's « Catalogue » (story 10-04): the copies on sale or removed, and the owner's removal
 * and restoration of one, through `@Roles('ADMIN')` routes with the admin's cookies (the first page
 * server side, the rest through the site's own origin `/api/v1/admin/*`). Every rule checked here
 * is checked by the API again.
 */

export type CatalogueStatus = "online" | "removed";
export type CatalogueFilter = { q: string; status: CatalogueStatus };

/** Keys of `adminCatalogue.errors`. */
export type CatalogueError = "notFound" | "signedOut" | "failed";
export type CatalogueOutcome = { ok: true } | { ok: false; error: CatalogueError };
export type CatalogueListOutcome = { ok: true; list: AdminListingList } | { ok: false; error: CatalogueError };
export type CatalogueRead = { kind: "signedOut" } | { kind: "forbidden" } | { kind: "ready"; list: AdminListingList };

/** The reason as the API keeps it: trimmed, spaces collapsed. */
const tidy = (value: string) => value.trim().replace(/\s+/g, " ");

/** Whether `value` may be sent as the reason to remove or restore (in code points, as the API counts). */
export function removalReasonFits(value: string): boolean {
  const length = [...tidy(value)].length;
  return length >= LISTING_MODERATION_RULES.reasonMin && length <= LISTING_MODERATION_RULES.reasonMax;
}

/** The first page, « En ligne », no search: server side, with the visitor's cookies. */
export async function getCatalogue(client: ApiClient): Promise<CatalogueRead> {
  const { data, response } = await client.GET("/v1/admin/listings", { params: { query: { status: "online" } }, cache: "no-store" });
  if (response.status === 401) return { kind: "signedOut" };
  if (response.status === 403) return { kind: "forbidden" };
  if (!data) throw new Error(`GET /v1/admin/listings failed with status ${response.status}`);
  return { kind: "ready", list: data };
}

/** A page of `filter`, after `cursor`: browser side. */
export async function fetchCatalogue(filter: CatalogueFilter, cursor: string | null = null, send: typeof fetch = fetch): Promise<CatalogueListOutcome> {
  const params = new URLSearchParams({ status: filter.status });
  const q = filter.q.trim().slice(0, LISTING_MODERATION_RULES.searchMax);
  if (q) params.set("q", q);
  if (cursor) params.set("cursor", cursor);
  try {
    const res = await fetchWithSession(`/api/v1/admin/listings?${params}`, { credentials: "same-origin", cache: "no-store" }, send);
    if (res.status === 401) return { ok: false, error: "signedOut" };
    if (!res.ok) return { ok: false, error: "failed" };
    return { ok: true, list: (await res.json()) as AdminListingList };
  } catch {
    return { ok: false, error: "failed" };
  }
}

async function moderate(id: string, action: "remove" | "restore", reason: string, send: typeof fetch): Promise<CatalogueOutcome> {
  let res: Response;
  try {
    res = await fetchWithSession(
      `/api/v1/admin/listings/${encodeURIComponent(id)}/${action}`,
      { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: tidy(reason) }) },
      send,
    );
  } catch {
    return { ok: false, error: "failed" };
  }
  if (res.ok) return { ok: true };
  if (res.status === 401) return { ok: false, error: "signedOut" };
  if (res.status === 404) return { ok: false, error: "notFound" };
  return { ok: false, error: "failed" };
}

/** « Retirer », with its reason (5–300 characters): the copy leaves every public page, its seller reads why. */
export const removeListing = (id: string, reason: string, send: typeof fetch = fetch) => moderate(id, "remove", reason, send);
/** « Remettre », with its reason: the copy goes back to the status it had. */
export const restoreListing = (id: string, reason: string, send: typeof fetch = fetch) => moderate(id, "restore", reason, send);
