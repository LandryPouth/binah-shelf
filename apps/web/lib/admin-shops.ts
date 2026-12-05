import type { ShopApplicationDetail, ShopCheckState, StoreChangeDetail } from "@binah/openapi-client";
import { SHOP_REVIEW_RULES, type ShopCheck } from "@binah/shared";
import { fetchWithSession } from "./session-client";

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
  | "invalid"
  | "phoneInUse"
  | "closed"
  | "signedOut"
  | "failed"
  // The book references (story 04-05).
  | "targetGone"
  | "isbnInvalid"
  | "isbnExists"
  | "isbnPending"
  | "workApproved"
  // Review round 1 of 04-05.
  | "workHasEditions"
  | "nothingToCorrect"
  | "crossed";
export type DeskOutcome = { ok: true } | { ok: false; error: DeskError };

type ApiErrorBody = { error?: { code?: string; details?: { status?: string } } };

/** The API's refusal as the desk says it: a decision already taken (or the row gone) refreshes the list. */
export async function refusal(res: Response): Promise<DeskError> {
  if (res.status === 401) return "signedOut";
  // Gone (an unknown id): the list is out of date, as for a decision already taken.
  if (res.status === 404) return "notPending";
  const error = ((await res.json().catch(() => ({}))) as ApiErrorBody).error;
  switch (error?.code) {
    case "NOT_PENDING":
      return "notPending";
    case "OWNER_GONE":
      return "ownerGone";
    case "OWN_APPLICATION":
    case "OWN_REQUEST":
    case "OWN_REFERENCE":
      return "own";
    case "MERGE_TARGET_NOT_APPROVED":
      return "targetGone";
    case "ISBN_INVALID":
      return "isbnInvalid";
    // An approved reference holds it: merge instead; another shop's pending one: decide that one first.
    case "ISBN_EXISTS":
      return error.details?.status === "PENDING_REVIEW" ? "isbnPending" : "isbnExists";
    case "WORK_APPROVED":
      return "workApproved";
    case "WORK_HAS_EDITIONS":
      return "workHasEditions";
    case "NOTHING_TO_CORRECT":
      return "nothingToCorrect";
    // Another decision touched the same book at the same instant: the list is reloaded.
    case "DECISION_CROSSED":
      return "crossed";
    // A change request the storefront's rules no longer allow (03-07): it stays, to be refused.
    case "CHANGE_INVALID":
      return "invalid";
    case "PHONE_IN_USE":
      return "phoneInUse";
    case "CALLBACK_CLOSED":
      return "closed";
    default:
      return res.status === 409 ? "notPending" : "failed";
  }
}

export async function call(path: string, method: "GET" | "POST" | "PUT", body: unknown, send: typeof fetch): Promise<Response | null> {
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

export async function outcome(res: Response | null): Promise<DeskOutcome> {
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

/** « Valider », with the optional note. */
export async function approveShop(id: string, send: typeof fetch = fetch, note = ""): Promise<DeskOutcome> {
  const tidy = tidyReason(note);
  return outcome(await call(shop(id, "/approve"), "POST", tidy ? { note: tidy } : {}, send));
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

const change = (id: string, action = "") => `store-change-requests/${encodeURIComponent(id)}${action}`;

export type ChangeDetailOutcome = { ok: true; detail: StoreChangeDetail } | { ok: false; error: DeskError };

/** A storefront's change request (story 03-07), read when the admin opens it: « ancien → nouveau » and the reason. */
export async function fetchStoreChange(id: string, send: typeof fetch = fetch): Promise<ChangeDetailOutcome> {
  const res = await call(change(id), "GET", undefined, send);
  if (!res) return { ok: false, error: "failed" };
  if (!res.ok) return { ok: false, error: await refusal(res) };
  return { ok: true, detail: (await res.json()) as StoreChangeDetail };
}

/** « Valider » a change request: the values go live. */
export async function approveStoreChange(id: string, send: typeof fetch = fetch): Promise<DeskOutcome> {
  return outcome(await call(change(id, "/approve"), "POST", {}, send));
}

/** « Refuser » a change request, with its reason (10–500 characters). */
export async function refuseStoreChange(id: string, reason: string, send: typeof fetch = fetch): Promise<DeskOutcome> {
  return outcome(await call(change(id, "/refuse"), "POST", { reason: tidyReason(reason) }, send));
}
