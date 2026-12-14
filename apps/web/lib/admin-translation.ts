import type { ApiClient, TranslationOverview } from "@binah/openapi-client";
import { ADMIN_REFUSALS, fetchWithSession, refusedByAdminGate } from "./session-client";

/** The reason of a change of the switch, as the API takes it (story 12-05): 10 to 500 characters. */
export const SWITCH_REASON = { min: 10, max: 500 } as const;

export type TranslationOverviewRead = { kind: "refused" } | { kind: "ready"; overview: TranslationOverview };

/**
 * « Traduction » of the desk, from `@Roles('ADMIN')` with the visitor's cookies (server side). Refused
 * (404 to anyone but an admin, 403 without the second factor, story 10-07): the layout's gate shows the 404 or the code screen.
 */
export async function getTranslationOverview(client: ApiClient): Promise<TranslationOverviewRead> {
  const { data, response } = await client.GET("/v1/admin/translation", { cache: "no-store" });
  if (ADMIN_REFUSALS.has(response.status)) return { kind: "refused" };
  if (!data) throw new Error(`GET /v1/admin/translation failed with status ${response.status}`);
  return { kind: "ready", overview: data };
}

/** The reason as the API keeps it: trimmed, spaces collapsed. */
export const tidySwitchReason = (value: string) => value.trim().replace(/\s+/g, " ");

/** Whether `value` may be sent with a change of the switch. */
export function switchReasonFits(value: string): boolean {
  const { length } = tidySwitchReason(value);
  return length >= SWITCH_REASON.min && length <= SWITCH_REASON.max;
}

export type SwitchOutcome = { ok: true; overview: TranslationOverview } | { ok: false; error: "signedOut" | "failed" };

/** Turns machine translation on or off, with the reason the journal keeps (browser side). */
export async function setTranslationSwitch(enabled: boolean, reason: string, send: typeof fetch = fetch): Promise<SwitchOutcome> {
  try {
    const res = await fetchWithSession(
      "/api/v1/admin/translation",
      { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ enabled, reason: tidySwitchReason(reason) }) },
      send,
    );
    if (!res.ok) return { ok: false, error: (await refusedByAdminGate(res)) ? "signedOut" : "failed" };
    return { ok: true, overview: (await res.json()) as TranslationOverview };
  } catch {
    return { ok: false, error: "failed" };
  }
}
