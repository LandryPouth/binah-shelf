import type { SellerOrderRow } from "@binah/openapi-client";
import { acceptCountdown, ORDER_REF_PATTERN } from "@binah/shared";
import { fetchWithSession } from "./session-client";

export type AcceptFailure = "gone" | "notApproved" | "failed";
export type AcceptOutcome = { ok: true; order: SellerOrderRow } | { ok: false; signedOut?: true; form?: AcceptFailure };

/**
 * « Accepter » (story 07-06): `POST /api/v1/seller/orders/{ref}/accept`, through the site's own
 * origin. The API decides (the shop is the session's, the order must be paid); a repeat answers the
 * same acceptance.
 */
export async function acceptOrder(ref: string, send: typeof fetch = fetch): Promise<AcceptOutcome> {
  if (!ORDER_REF_PATTERN.test(ref)) return { ok: false, form: "gone" };
  let res: Response;
  try {
    res = await fetchWithSession(`/api/v1/seller/orders/${encodeURIComponent(ref)}/accept`, { method: "POST", credentials: "same-origin" }, send);
  } catch {
    return { ok: false, form: "failed" };
  }
  if (res.ok) return { ok: true, order: (await res.json()) as SellerOrderRow };
  if (res.status === 401) return { ok: false, signedOut: true };
  if (res.status === 403) return { ok: false, form: "notApproved" };
  // ORDER_NOT_FOUND (another shop's, or no longer paid) or ORDER_NOT_ACCEPTABLE (already further on).
  if (res.status === 404 || res.status === 409) return { ok: false, form: "gone" };
  return { ok: false, form: "failed" };
}

/** The due text's key and values for a row « À accepter » (« Il reste 1 h 40 »), and whether it is urgent. */
export function dueOf(acceptBy: string | null, now: Date): { key: "leftHours" | "leftMinutes" | "overdue"; values: Record<string, string | number>; urgent: boolean } | null {
  if (!acceptBy) return null;
  const left = acceptCountdown(acceptBy, now);
  if (left.overdue) return { key: "overdue", values: {}, urgent: true };
  if (left.hours === 0) return { key: "leftMinutes", values: { minutes: left.minutes }, urgent: left.urgent };
  return { key: "leftHours", values: { hours: left.hours, minutes: String(left.minutes).padStart(2, "0") }, urgent: left.urgent };
}
