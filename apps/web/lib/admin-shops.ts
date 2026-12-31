import type { AdminShopList, ShopApplicationDetail, ShopCheckState } from "@binah/openapi-client";
import { SHOP_REVIEW_RULES, SHOP_SUSPENSION_RULES, type ShopCheck } from "@binah/shared";
import { fetchWithSession, refusedByAdminGate } from "./session-client";

/**
 * The guichet's calls from the browser (stories 03-01, 03-04), through the site's own origin
 * (`/api/v1/admin/*`): `@Roles('ADMIN')` decides on the API from the session's cookies; every
 * rule checked here is checked there again.
 */

/** Keys of `adminDesk.errors` in fr.json. */
export type DeskError =
  | "notPending"
  | "ownerGone"
  | "own"
  | "phoneInUse"
  | "ownerNameChanged"
  | "closed"
  | "sameAsOtherBook"
  | "signedOut"
  | "failed";
export type DeskOutcome = { ok: true } | { ok: false; error: DeskError };

type ApiErrorBody = { error?: { code?: string } };

/** The API's refusal as the desk says it: a decision already taken (or the row gone) refreshes the list. */
async function refusal(res: Response): Promise<DeskError> {
  // The session gone, not an admin any more, or the second factor's 12 hours over (story 10-07):
  // a refresh brings the gate back.
  if (await refusedByAdminGate(res)) return "signedOut";
  // Gone (an unknown id): the list is out of date, as for a decision already taken.
  if (res.status === 404) return "notPending";
  const error = ((await res.json().catch(() => ({}))) as ApiErrorBody).error;
  switch (error?.code) {
    case "NOT_PENDING":
      return "notPending";
    case "OWNER_GONE":
      return "ownerGone";
    case "OWN_APPLICATION":
      return "own";
    case "PHONE_IN_USE":
      return "phoneInUse";
    case "OWNER_NAME_CHANGED":
      return "ownerNameChanged";
    case "CALLBACK_CLOSED":
      return "closed";
    case "FACTS_SAME_AS_OTHER_BOOK":
      return "sameAsOtherBook";
    default:
      return res.status === 409 ? "notPending" : "failed";
  }
}

async function call(path: string, method: "GET" | "POST" | "PUT", body: unknown, send: typeof fetch): Promise<Response | null> {
  try {
    return await fetchWithSession(
      `/api/v1/admin/${path}`,
      {
        method,
        credentials: "same-origin",
        ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      },
      send,
    );
  } catch {
    return null;
  }
}

async function outcome(res: Response | null): Promise<DeskOutcome> {
  if (!res) return { ok: false, error: "failed" };
  return res.ok ? { ok: true } : { ok: false, error: await refusal(res) };
}

const shop = (id: string, action = "") => `shop-applications/${encodeURIComponent(id)}${action}`;

/** The reason or note as the API keeps it: trimmed, spaces collapsed. */
export const tidyReason = (value: string) => value.trim().replace(/\s+/g, " ");

/** Whether `value` may be sent to refuse or to ask for a change (`SHOP_REVIEW_RULES`). */
export function reasonFits(value: string): boolean {
  const { length } = tidyReason(value);
  return length >= SHOP_REVIEW_RULES.reasonMin && length <= SHOP_REVIEW_RULES.reasonMax;
}

/**
 * « Valider », with the optional note and `ownerName`, the applicant's name as the desk showed it:
 * the approval records that name (story 08-05), and refuses if it moved.
 */
export async function approveShop(id: string, send: typeof fetch = fetch, note = "", ownerName?: string): Promise<DeskOutcome> {
  const tidy = tidyReason(note);
  return outcome(await call(shop(id, "/approve"), "POST", { ...(tidy && { note: tidy }), ...(ownerName !== undefined && { ownerName }) }, send));
}

/** « Refuser », with its reason (10–500 characters). */
export async function refuseShop(id: string, reason: string, send: typeof fetch = fetch): Promise<DeskOutcome> {
  return outcome(await call(shop(id, "/refuse"), "POST", { reason: tidyReason(reason) }, send));
}

/** « Demander un complément », with its note (10–500 characters). */
export async function requestShopChanges(id: string, note: string, send: typeof fetch = fetch): Promise<DeskOutcome> {
  return outcome(await call(shop(id, "/request-changes"), "POST", { note: tidyReason(note) }, send));
}

/** Ticks or unticks a check; the API answers every check of the application. */
export async function setShopCheck(
  id: string,
  check: ShopCheck,
  seen: boolean,
  send: typeof fetch = fetch,
): Promise<{ ok: true; checks: ShopCheckState[] } | { ok: false; error: DeskError }> {
  const res = await call(shop(id, `/checks/${check}`), "PUT", { seen }, send);
  if (!res) return { ok: false, error: "failed" };
  if (!res.ok) return { ok: false, error: await refusal(res) };
  return { ok: true, checks: ((await res.json()) as { checks: ShopCheckState[] }).checks };
}

export type DetailOutcome = { ok: true; detail: ShopApplicationDetail } | { ok: false; error: DeskError };

/** The application's detail, read when the admin opens it. */
export async function fetchShopDetail(id: string, send: typeof fetch = fetch): Promise<DetailOutcome> {
  const res = await call(shop(id), "GET", undefined, send);
  if (!res) return { ok: false, error: "failed" };
  if (!res.ok) return { ok: false, error: await refusal(res) };
  return { ok: true, detail: (await res.json()) as ShopApplicationDetail };
}

/** « Fait » on a callback request. */
export async function markCallbackDone(id: string, send: typeof fetch = fetch): Promise<DeskOutcome> {
  return outcome(await call(`callback-requests/${encodeURIComponent(id)}/done`, "POST", undefined, send));
}

/** The facts of a book the owner sets (story 15-07: « Corriger » a « Fiche à corriger »), with the reason. */
export type FactsCorrection = {
  title: string;
  author: string;
  publisher: string | null;
  publishedYear: number | null;
  pages: number | null;
  language: string | null;
  reason: string;
};

/** « Corriger » (`PUT /v1/admin/isbn-facts/:isbn`): for every edition of the work, journaled. 404: already closed. */
export async function correctFacts(isbn: string, correction: FactsCorrection, send: typeof fetch = fetch): Promise<DeskOutcome> {
  return outcome(await call(`isbn-facts/${encodeURIComponent(isbn)}`, "PUT", correction, send));
}

/** « Ignorer » (`POST /v1/admin/isbn-facts/:isbn/dismiss`): the reports closed, journaled. */
export async function dismissFacts(isbn: string, send: typeof fetch = fetch): Promise<DeskOutcome> {
  return outcome(await call(`isbn-facts/${encodeURIComponent(isbn)}/dismiss`, "POST", {}, send));
}

/** Keys of `adminDesk.shops.errors`: why a suspension or a reinstatement did not go through (story 10-03). */
export type ModerationError = "notSuspendable" | "notFound" | "signedOut" | "failed";
export type ModerationOutcome = { ok: true } | { ok: false; error: ModerationError };

/** Whether `value` may be sent as the reason to suspend or reinstate (`SHOP_SUSPENSION_RULES`, in code points as the API counts). */
export function suspensionReasonFits(value: string): boolean {
  const length = [...tidyReason(value)].length;
  return length >= SHOP_SUSPENSION_RULES.reasonMin && length <= SHOP_SUSPENSION_RULES.reasonMax;
}

export type ShopListFilter = { q: string; status: "approved" | "suspended" | null };
export type ShopListOutcome = { ok: true; list: AdminShopList } | { ok: false; error: ModerationError };

/** « Toutes les boutiques » (story 10-03): the approved and suspended shops, by name, a page after `cursor`. */
export async function fetchAdminShops(filter: ShopListFilter, cursor: string | null = null, send: typeof fetch = fetch): Promise<ShopListOutcome> {
  const params = new URLSearchParams();
  const q = filter.q.trim();
  if (q) params.set("q", q);
  if (filter.status) params.set("status", filter.status);
  if (cursor) params.set("cursor", cursor);
  const query = params.toString();
  const res = await call(`shops${query ? `?${query}` : ""}`, "GET", undefined, send);
  if (!res) return { ok: false, error: "failed" };
  // The gate refused (session gone, not an admin, or the second factor's 12 hours over, story 10-07): a refresh brings it back.
  if (!res.ok) return { ok: false, error: (await refusedByAdminGate(res)) ? "signedOut" : "failed" };
  return { ok: true, list: (await res.json()) as AdminShopList };
}

async function moderation(res: Response | null): Promise<ModerationOutcome> {
  if (!res) return { ok: false, error: "failed" };
  if (res.ok) return { ok: true };
  if (await refusedByAdminGate(res)) return { ok: false, error: "signedOut" };
  const code = ((await res.json().catch(() => ({}))) as ApiErrorBody).error?.code;
  if (code === "SHOP_NOT_SUSPENDABLE") return { ok: false, error: "notSuspendable" };
  if (code === "SHOP_NOT_FOUND") return { ok: false, error: "notFound" };
  return { ok: false, error: "failed" };
}

/** « Suspendre », with its reason (5–300 characters): the shop leaves every public page. */
export async function suspendShop(id: string, reason: string, send: typeof fetch = fetch): Promise<ModerationOutcome> {
  return moderation(await call(`shops/${encodeURIComponent(id)}/suspend`, "POST", { reason: tidyReason(reason) }, send));
}

/** « Réactiver », with its reason (5–300 characters): the shop is approved again, as it was. */
export async function reinstateShop(id: string, reason: string, send: typeof fetch = fetch): Promise<ModerationOutcome> {
  return moderation(await call(`shops/${encodeURIComponent(id)}/reinstate`, "POST", { reason: tidyReason(reason) }, send));
}
