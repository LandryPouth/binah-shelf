import { type ApiClient, type OwnerOrder } from "@binah/openapi-client";
import { ORDER_HANDOVER_RULES, ORDER_REF_PATTERN } from "@binah/shared";
import { tidyReason } from "./admin-shops";
import { fetchWithSession } from "./session-client";

/**
 * The owner's order page (story 09-03): read an order by its ref and confirm its handover by hand
 * when the code cannot (reader without their phone, shop suspended). Both are `@Roles('ADMIN')`
 * with the visitor's cookies; the API checks again every rule checked here, and never gives the code.
 */

export type OwnerOrderRead = { kind: "signedOut" } | { kind: "forbidden" } | { kind: "missing" } | { kind: "ready"; order: OwnerOrder };

/** `GET /v1/admin/orders/{ref}`, server side. A ref that is not one is missing without a call. */
export async function getOwnerOrder(client: ApiClient, ref: string): Promise<OwnerOrderRead> {
  const upper = ref.toUpperCase();
  if (!ORDER_REF_PATTERN.test(upper)) return { kind: "missing" };
  const { data, response } = await client.GET("/v1/admin/orders/{ref}", { params: { path: { ref: upper } }, cache: "no-store" });
  if (response.status === 401) return { kind: "signedOut" };
  if (response.status === 403) return { kind: "forbidden" };
  if (response.status === 404) return { kind: "missing" };
  if (!data) throw new Error(`GET /v1/admin/orders/{ref} failed with status ${response.status}`);
  return { kind: "ready", order: data };
}

/** Whether `value` may be sent as the reason (`ORDER_HANDOVER_RULES`, in code points as the API counts). */
export function handoverReasonFits(value: string): boolean {
  const length = Array.from(tidyReason(value)).length;
  return length >= ORDER_HANDOVER_RULES.reasonMin && length <= ORDER_HANDOVER_RULES.reasonMax;
}

/** Keys of `adminOrders.errors`. */
export type OwnerHandoverError = "signedOut" | "forbidden" | "alreadyHandedOver" | "notReady" | "missing" | "failed";
export type OwnerHandoverOutcome = { ok: true; order: OwnerOrder } | { ok: false; error: OwnerHandoverError };

/** « Confirmer la remise », from the browser: `POST /v1/admin/orders/{ref}/handover { reason }`. */
export async function confirmHandover(ref: string, reason: string, send: typeof fetch = fetch): Promise<OwnerHandoverOutcome> {
  if (!ORDER_REF_PATTERN.test(ref)) return { ok: false, error: "missing" };
  let res: Response;
  try {
    res = await fetchWithSession(
      `/api/v1/admin/orders/${encodeURIComponent(ref)}/handover`,
      { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: tidyReason(reason) }) },
      send,
    );
  } catch {
    return { ok: false, error: "failed" };
  }
  if (res.ok) return { ok: true, order: (await res.json()) as OwnerOrder };
  if (res.status === 401) return { ok: false, error: "signedOut" };
  // The owner's role went between the page and the click (review 1, P3): said plainly, not "try again".
  if (res.status === 403) return { ok: false, error: "forbidden" };
  if (res.status === 404) return { ok: false, error: "missing" };
  const code = ((await res.json().catch(() => ({}))) as { error?: { code?: string } }).error?.code;
  if (code === "ORDER_ALREADY_HANDED_OVER") return { ok: false, error: "alreadyHandedOver" };
  if (code === "ORDER_NOT_READY") return { ok: false, error: "notReady" };
  return { ok: false, error: "failed" };
}
