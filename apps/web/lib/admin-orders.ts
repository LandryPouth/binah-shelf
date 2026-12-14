import { type ApiClient, type OwnerOrder } from "@binah/openapi-client";
import { ORDER_HANDOVER_RULES, ORDER_REF_PATTERN } from "@binah/shared";
import { tidyReason } from "./admin-shops";
import { ADMIN_REFUSALS, fetchWithSession, refusedByAdminGate } from "./session-client";

/**
 * The owner's order page (story 09-03): read an order by its ref and confirm its handover by hand
 * when the code cannot (reader without their phone, shop suspended). Both are `@Roles('ADMIN')`
 * with the visitor's cookies; the API checks again every rule checked here, and never gives the code.
 */

export type OwnerOrderRead = { kind: "refused" } | { kind: "missing" } | { kind: "ready"; order: OwnerOrder };

/**
 * `GET /v1/admin/orders/{ref}`, server side. A ref that is not one is missing without a call. The
 * desk's gate refusing (404 `NOT_FOUND` to anyone but a confirmed admin, 403 `SECOND_FACTOR_REQUIRED`,
 * story 10-07) is `refused`: the layout shows the 404 or the code screen. Only `ORDER_NOT_FOUND` is missing.
 */
export async function getOwnerOrder(client: ApiClient, ref: string): Promise<OwnerOrderRead> {
  const upper = ref.toUpperCase();
  if (!ORDER_REF_PATTERN.test(upper)) return { kind: "missing" };
  const { data, error, response } = await client.GET("/v1/admin/orders/{ref}", { params: { path: { ref: upper } }, cache: "no-store" });
  const code = (error as { error?: { code?: string } } | undefined)?.error?.code;
  if (response.status === 404 && code === "ORDER_NOT_FOUND") return { kind: "missing" };
  if (ADMIN_REFUSALS.has(response.status)) return { kind: "refused" };
  if (!data) throw new Error(`GET /v1/admin/orders/{ref} failed with status ${response.status}`);
  return { kind: "ready", order: data };
}

/**
 * The reason as it is sent: spaces collapsed, then every hidden character (`\p{Cc}`, `\p{Cf}`: a
 * zero-width space or a direction mark pasted with the text) dropped. The API refuses them
 * (`VALIDATION_FAILED`), so a pasted one would fail again on each retry with no way to see why.
 */
export function tidyHandoverReason(value: string): string {
  return tidyReason(tidyReason(value).replace(/[\p{Cc}\p{Cf}]/gu, ""));
}

/** Whether `value` may be sent as the reason (`ORDER_HANDOVER_RULES`, in code points as the API counts). */
export function handoverReasonFits(value: string): boolean {
  const length = Array.from(tidyHandoverReason(value)).length;
  return length >= ORDER_HANDOVER_RULES.reasonMin && length <= ORDER_HANDOVER_RULES.reasonMax;
}

/** Keys of `adminOrders.errors`. */
export type OwnerHandoverError = "refused" | "ownOrder" | "alreadyHandedOver" | "notReady" | "missing" | "failed";
export type OwnerHandoverOutcome = { ok: true; order: OwnerOrder } | { ok: false; error: OwnerHandoverError };

/** « Confirmer la remise », from the browser: `POST /v1/admin/orders/{ref}/handover { reason }`. */
export async function confirmHandover(ref: string, reason: string, send: typeof fetch = fetch): Promise<OwnerHandoverOutcome> {
  if (!ORDER_REF_PATTERN.test(ref)) return { ok: false, error: "missing" };
  let res: Response;
  try {
    res = await fetchWithSession(
      `/api/v1/admin/orders/${encodeURIComponent(ref)}/handover`,
      { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: tidyHandoverReason(reason) }) },
      send,
    );
  } catch {
    return { ok: false, error: "failed" };
  }
  if (res.ok) return { ok: true, order: (await res.json()) as OwnerOrder };
  // The desk's gate refused between the page and the click (session gone, no longer an admin, or the
  // second factor's 12 hours over, story 10-07): the page read again shows the 404 or the code screen.
  if (await refusedByAdminGate(res)) return { ok: false, error: "refused" };
  const code = ((await res.json().catch(() => ({}))) as { error?: { code?: string } }).error?.code;
  if (res.status === 404) return { ok: false, error: "missing" };
  if (code === "OWN_ORDER") return { ok: false, error: "ownOrder" };
  if (code === "ORDER_ALREADY_HANDED_OVER") return { ok: false, error: "alreadyHandedOver" };
  if (code === "ORDER_NOT_READY") return { ok: false, error: "notReady" };
  return { ok: false, error: "failed" };
}
