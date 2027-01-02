import type { ApiClient, DeskPayout, DeskPayoutList, MoneyOut } from "@binah/openapi-client";
import { ADMIN_REFUSALS, errorCodeOf, fetchWithSession, refusedByAdminGate } from "./session-client";

/*
 * « Versements aux boutiques » of the desk (story 08-19): whether money leaves, the payouts that wait
 * for a decision, and the owner's four actions, each with a reason. The API decides what may be done
 * and on how much; nothing here sends an amount or a number.
 */

export type PayoutFilter = "attention" | "all";
export type PayoutActionName = DeskPayout["actions"][number];

export type PayoutDeskRead = { kind: "refused" } | { kind: "ready"; money: MoneyOut; list: DeskPayoutList };

/**
 * The band and the first page, from `@Roles('ADMIN')` with the visitor's cookies (server side).
 * Refused (404 to anyone but an admin, 403 without the second factor): the layout's gate answers.
 */
export async function getPayoutDesk(client: ApiClient): Promise<PayoutDeskRead> {
  const [money, list] = await Promise.all([client.GET("/v1/admin/money-out", { cache: "no-store" }), client.GET("/v1/admin/payouts", { cache: "no-store" })]);
  if (ADMIN_REFUSALS.has(money.response.status) || ADMIN_REFUSALS.has(list.response.status)) return { kind: "refused" };
  if (!money.data) throw new Error(`GET /v1/admin/money-out failed with status ${money.response.status}`);
  if (!list.data) throw new Error(`GET /v1/admin/payouts failed with status ${list.response.status}`);
  return { kind: "ready", money: money.data, list: list.data };
}

/** What « À traiter » says of it; nothing when either cannot be read, so the queue still shows. */
export async function getDeskPayoutNews(client: ApiClient): Promise<{ stopped: boolean; waiting: number }> {
  const read = <T>(request: Promise<{ data?: T }>) => request.then(({ data }) => data).catch(() => undefined);
  const [money, list] = await Promise.all([read(client.GET("/v1/admin/money-out", { cache: "no-store" })), read(client.GET("/v1/admin/payouts", { cache: "no-store" }))]);
  return { stopped: money?.stopped === true, waiting: list?.attentionCount ?? 0 };
}

async function read<T>(url: string, send: typeof fetch): Promise<{ ok: true; data: T } | { ok: false; error: "signedOut" | "failed" }> {
  try {
    const res = await fetchWithSession(url, { credentials: "same-origin", cache: "no-store" }, send);
    if (await refusedByAdminGate(res)) return { ok: false, error: "signedOut" };
    if (!res.ok) return { ok: false, error: "failed" };
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, error: "failed" };
  }
}

export const readMoneyOut = (send: typeof fetch = fetch) => read<MoneyOut>("/api/v1/admin/money-out", send);

export const readDeskPayouts = (state: PayoutFilter, cursor?: string, send: typeof fetch = fetch) =>
  read<DeskPayoutList>(`/api/v1/admin/payouts?${new URLSearchParams({ state, ...(cursor ? { cursor } : {}) })}`, send);

/** Refusals that changed nothing, each with its sentence. */
export const DESK_REFUSALS = ["STOP_CHANGED", "PAYOUT_NOT_PAYABLE", "PAYOUT_ABOVE_DAILY_LIMIT", "PAYOUT_NO_ROOM", "PAYOUT_NOT_HELD", "PAYOUT_NOT_CANCELLABLE", "PAYOUT_NOT_FOUND", "PAYOUT_NUMBER_NOT_REFUSED", "OWN_SHOP"] as const;
export type DeskRefusal = (typeof DESK_REFUSALS)[number];

/** `unanswered`: no answer, or a broken server's: it may have been done, and the page reads again. */
export type DeskOutcome = { ok: true; waiting: boolean } | { ok: false; error: "signedOut" | "failed" | "unanswered" } | { ok: false; error: "refused"; code: DeskRefusal };

async function post(url: string, body: object, send: typeof fetch): Promise<DeskOutcome> {
  try {
    const res = await fetchWithSession(url, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, send);
    // A payout sent again answers its row, which says whether it can leave now.
    if (res.ok) return { ok: true, waiting: ((await res.json().catch(() => null)) as Partial<DeskPayout> | null)?.waiting === true };
    if (await refusedByAdminGate(res)) return { ok: false, error: "signedOut" };
    const code = await errorCodeOf(res);
    const known = DESK_REFUSALS.find((refusal) => refusal === code);
    if (known) return { ok: false, error: "refused", code: known };
    return { ok: false, error: res.status >= 500 ? "unanswered" : "failed" };
  } catch {
    return { ok: false, error: "unanswered" };
  }
}

/** « Relancer les sorties »: lifts the stop shown, no other. */
export const restartMoneyOut = (stopId: string | null, reason: string, send: typeof fetch = fetch) => post("/api/v1/admin/money-out/restart", { reason, stopId }, send);

const ACTION_PATHS: Record<PayoutActionName, string> = { resume: "resume", cancel: "cancel", clearNumber: "clear-number" };

export const decidePayout = (action: PayoutActionName, id: string, reason: string, send: typeof fetch = fetch) =>
  post(`/api/v1/admin/payouts/${encodeURIComponent(id)}/${ACTION_PATHS[action]}`, { reason }, send);
