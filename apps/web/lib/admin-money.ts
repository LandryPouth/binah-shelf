import type { ApiClient, components } from "@binah/openapi-client";
import { ADMIN_REFUSALS, fetchWithSession, refusedByAdminGate } from "./session-client";

/*
 * « Argent » of the desk (story 08-09): the figures are the API's, whole CFA francs; the page only
 * says them. Nothing here moves money.
 */

export type MoneyView = components["schemas"]["MoneyViewDto"];
export type MoneyRun = components["schemas"]["MoneyRunDto"];
export type ShopMoneyList = components["schemas"]["ShopMoneyListDto"];

export type MoneyRead = { kind: "refused" } | { kind: "ready"; view: MoneyView; shops: ShopMoneyList };

/**
 * « Argent », from `@Roles('ADMIN')` with the visitor's cookies (server side). Refused (404 to anyone
 * but an admin, 403 without the second factor): the layout's gate shows the 404 or the code screen.
 */
export async function getMoney(client: ApiClient): Promise<MoneyRead> {
  const [view, shops] = [await client.GET("/v1/admin/money", { cache: "no-store" }), await client.GET("/v1/admin/money/shops", { cache: "no-store" })];
  if (ADMIN_REFUSALS.has(view.response.status) || ADMIN_REFUSALS.has(shops.response.status)) return { kind: "refused" };
  if (!view.data || !shops.data) throw new Error(`GET /v1/admin/money failed with status ${view.data ? shops.response.status : view.response.status}`);
  return { kind: "ready", view: view.data, shops: shops.data };
}

/** Why a comparison has no verdict, as the messages name it. */
export type MoneyFailure = "moving" | "refused" | "invalid" | "noAnswer";

export function moneyFailure(failure: MoneyRun["failure"]): MoneyFailure {
  if (failure === "MOVING") return "moving";
  if (failure === "REFUSED") return "refused";
  return failure === "NOT_A_BALANCE" ? "invalid" : "noAnswer";
}

/**
 * What of a shortfall is put down to fees: what is missing beyond the money under way out, which MMGate
 * may already have taken and which is no fee. One rule for « Argent » and « À traiter ».
 */
export function feesXaf(run: MoneyRun): number {
  return -(run.differenceXaf ?? 0) - (run.inFlightOutXaf ?? 0);
}

/** The money under way a gap may hold: leaving when MMGate has less than us, coming in when it has more. */
export function underWay(run: MoneyRun): { direction: "in" | "out"; amountXaf: number } | null {
  const more = (run.differenceXaf ?? 0) > 0;
  const amountXaf = (more ? run.inFlightInXaf : run.inFlightOutXaf) ?? 0;
  return amountXaf > 0 ? { direction: more ? "in" : "out", amountXaf } : null;
}

/** What the desk's home says of the money (story 08-09): the night's run, when it wants the owner. A failed read says nothing. */
export type DeskMoney =
  | { kind: "drift"; amountXaf: number }
  | { kind: "fees"; amountXaf: number }
  | { kind: "silent"; since: string; failure: MoneyFailure }
  | { kind: "stopped"; since: string }
  | { kind: "gaps"; count: number };

export function deskMoney(view: Pick<MoneyView, "simulated" | "night" | "byHand" | "answeredNight" | "silentSince"> | undefined): DeskMoney[] {
  const night = view?.night;
  if (!night || view.simulated) return [];
  const said: DeskMoney[] = [];
  // After a night with no verdict, a comparison by hand that got one (the API sends it only when newer)
  // ends the silence: what it saw is what stands.
  const byHand = !night.verdict && view.byHand?.verdict ? view.byHand : null;
  const current = byHand ?? night;
  // A night with no verdict does not end a gap: the last comparison that had one before it still says it.
  const seen = current.verdict ? current : view.answeredNight;
  if (seen?.verdict === "DRIFT") said.push({ kind: "drift", amountXaf: Math.abs(seen.differenceXaf ?? 0) });
  if (current.verdict === "FEES") said.push({ kind: "fees", amountXaf: feesXaf(current) });
  // An old night: the job has stopped, whatever that night said.
  if (night.stale) said.push({ kind: "stopped", since: night.at });
  else if (!byHand && night.failure && night.final) said.push({ kind: "silent", since: view.silentSince ?? night.at, failure: moneyFailure(night.failure) });
  const gaps = night.unbooked + night.stray + night.payouts;
  if (gaps > 0) said.push({ kind: "gaps", count: gaps });
  return said;
}

export async function getDeskMoney(client: ApiClient): Promise<DeskMoney[]> {
  try {
    const { data } = await client.GET("/v1/admin/money", { cache: "no-store" });
    return deskMoney(data);
  } catch {
    return [];
  }
}

export type CompareOutcome = { ok: true } | { ok: false; error: "tooSoon" | "signedOut" | "failed" };

/** « Comparer maintenant » (browser side): one a minute for everyone. */
export async function compareNow(send: typeof fetch = fetch): Promise<CompareOutcome> {
  try {
    const res = await fetchWithSession("/api/v1/admin/money/compare", { method: "POST", credentials: "same-origin" }, send);
    if (res.ok) return { ok: true };
    if (res.status === 429) return { ok: false, error: "tooSoon" };
    return { ok: false, error: (await refusedByAdminGate(res)) ? "signedOut" : "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}

/** The next page of shops (browser side); null when it cannot be read. */
export async function moreShops(after: string, send: typeof fetch = fetch): Promise<ShopMoneyList | null> {
  try {
    const res = await fetchWithSession(`/api/v1/admin/money/shops?after=${encodeURIComponent(after)}`, { credentials: "same-origin" }, send);
    return res.ok ? ((await res.json()) as ShopMoneyList) : null;
  } catch {
    return null;
  }
}
