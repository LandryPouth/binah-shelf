import type { ApiClient, OwnerDispute, OwnerDisputeList } from "@binah/openapi-client";
import { DISPUTE_DECISION_RULES, type DisputeDecidedAgainstName, type DisputeDecisionOutcome } from "@binah/shared";
import { tidyHandoverReason } from "./admin-orders";
import { ADMIN_REFUSALS, fetchWithSession, refusedByAdminGate } from "./session-client";

/**
 * « Litiges » of the guichet (story 09-05): the disputes reader and shop did not settle, one read in
 * full, and the owner's decision. Every read is `@Roles('ADMIN')` with the visitor's cookies (the
 * layout's gate is UX only, RULES.md); the API checks again every rule checked here.
 */

export type OwnerDisputesRead = { kind: "refused" } | { kind: "ready"; list: OwnerDisputeList };
export type OwnerDisputeRead = { kind: "refused" } | { kind: "missing" } | { kind: "ready"; dispute: OwnerDispute };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `GET /v1/admin/disputes`, server side: refused by the desk's gate (story 10-07), or the escalated disputes. */
export async function getOwnerDisputes(client: ApiClient): Promise<OwnerDisputesRead> {
  const { data, response } = await client.GET("/v1/admin/disputes", { cache: "no-store" });
  if (ADMIN_REFUSALS.has(response.status)) return { kind: "refused" };
  if (!data) throw new Error(`GET /v1/admin/disputes failed with status ${response.status}`);
  return { kind: "ready", list: data };
}

/** `GET /v1/admin/disputes/count`, server side: the desk's « N litiges à trancher », without reading the rows (null when refused). */
export async function getOwnerDisputeCount(client: ApiClient): Promise<number | null> {
  const { data, response } = await client.GET("/v1/admin/disputes/count", { cache: "no-store" });
  if (ADMIN_REFUSALS.has(response.status)) return null;
  if (!data) throw new Error(`GET /v1/admin/disputes/count failed with status ${response.status}`);
  return data.total;
}

/** `GET /v1/admin/disputes/{id}`, server side. Only `DISPUTE_NOT_FOUND` (or an id that is not one) is missing. */
export async function getOwnerDispute(client: ApiClient, id: string): Promise<OwnerDisputeRead> {
  if (!UUID.test(id)) return { kind: "missing" };
  const { data, error, response } = await client.GET("/v1/admin/disputes/{id}", { params: { path: { id } }, cache: "no-store" });
  const code = (error as { error?: { code?: string } } | undefined)?.error?.code;
  if (response.status === 404 && code === "DISPUTE_NOT_FOUND") return { kind: "missing" };
  if (ADMIN_REFUSALS.has(response.status)) return { kind: "refused" };
  if (!data) throw new Error(`GET /v1/admin/disputes/{id} failed with status ${response.status}`);
  return { kind: "ready", dispute: data };
}

/** The sides that go with an outcome: a refund is against the shop or no one, no refund against the reader or no one. */
export function sidesOf(outcome: DisputeDecisionOutcome): readonly DisputeDecidedAgainstName[] {
  return DISPUTE_DECISION_RULES.sides[outcome];
}

/** Whether `value` may be sent as the decision's reason (10 to 500 code points once tidied, as the API counts). */
export function decisionReasonFits(value: string): boolean {
  const length = Array.from(tidyHandoverReason(value)).length;
  return length >= DISPUTE_DECISION_RULES.reasonMin && length <= DISPUTE_DECISION_RULES.reasonMax;
}

export type DisputeDecision = { outcome: DisputeDecisionOutcome; itemIds?: string[]; decidedAgainst: DisputeDecidedAgainstName; reason: string; badFaith?: boolean };

/** Keys of `adminDisputes.errors`. */
export type DecisionError = "refused" | "alreadyDecided" | "notEscalated" | "ownOrder" | "invalid" | "missing" | "failed";
export type DecisionOutcome = { ok: true; dispute: OwnerDispute } | { ok: false; error: DecisionError };

const ERRORS: Record<string, DecisionError> = {
  DISPUTE_ALREADY_DECIDED: "alreadyDecided",
  DISPUTE_NOT_ESCALATED: "notEscalated",
  OWN_ORDER: "ownOrder",
  DISPUTE_DECISION_INVALID: "invalid",
  VALIDATION_FAILED: "invalid",
  DISPUTE_NOT_FOUND: "missing",
};

/** « Enregistrer la décision », from the browser: `POST /v1/admin/disputes/{id}/decision`. */
export async function decideDispute(id: string, decision: DisputeDecision, send: typeof fetch = fetch): Promise<DecisionOutcome> {
  if (!UUID.test(id)) return { ok: false, error: "missing" };
  const body = { ...decision, reason: tidyHandoverReason(decision.reason), ...(decision.outcome === "REFUND_ITEMS" ? { itemIds: decision.itemIds ?? [] } : { itemIds: undefined }) };
  let res: Response;
  try {
    res = await fetchWithSession(
      `/api/v1/admin/disputes/${encodeURIComponent(id)}/decision`,
      { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
      send,
    );
  } catch {
    return { ok: false, error: "failed" };
  }
  if (res.ok) return { ok: true, dispute: (await res.json()) as OwnerDispute };
  // The desk's gate refused between the page and the click (story 10-07): the page read again shows it.
  if (await refusedByAdminGate(res)) return { ok: false, error: "refused" };
  const code = ((await res.json().catch(() => ({}))) as { error?: { code?: string } }).error?.code;
  return { ok: false, error: (code && ERRORS[code]) || "failed" };
}
