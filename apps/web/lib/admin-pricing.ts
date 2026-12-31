import type { ApiClient, PricingSettings } from "@binah/openapi-client";
import { charLength } from "@binah/shared";
import { ADMIN_REFUSALS, fetchWithSession, refusedByAdminGate } from "./session-client";

/*
 * « Réglages » of the desk (story 08-12): the three rates of « Frais de service », kept by the API in
 * basis points (1 000 = 10 %), typed and read by the owner in percent. No amount is worked out here.
 */

export const RATE_FIELDS = ["commissionRateBps", "providerFeeBps", "buyerShareBps"] as const;
export type RateField = (typeof RATE_FIELDS)[number];
export type Rates = Record<RateField, number>;

/** The bounds and steps the API takes, in basis points. */
export const RATE_RULES: Record<RateField, { max: number; step: number }> = {
  commissionRateBps: { max: 3000, step: 50 },
  providerFeeBps: { max: 1500, step: 10 },
  buyerShareBps: { max: 10_000, step: 500 },
};

/** The reason of a change, as the API takes it: 10 to 300 characters. */
export const PRICING_REASON = { min: 10, max: 300 } as const;

/** A percent's number as the page writes it: « 8,5 » in French, « 8.5 » in English. */
export function percentNumber(bps: number, locale: string): string {
  const decimals = String(bps % 100).padStart(2, "0").replace(/0+$/, "");
  return `${Math.floor(bps / 100)}${decimals ? `${locale === "fr" ? "," : "."}${decimals}` : ""}`;
}

/** « 8,5 % » (a narrow no-break space, as French writes it) / « 8.5% ». */
export function percentText(bps: number, locale: string): string {
  return `${percentNumber(bps, locale)}${locale === "fr" ? "\u202F%" : "%"}`;
}

/** What the owner typed, in basis points: « 8,5 », « 8.5 » and « 8,5 % » read alike; anything else is null. */
export function readPercent(text: string): number | null {
  const found = /^(\d{1,3})(?:[.,](\d{1,2}))?%?$/.exec(text.replace(/\s/g, ""));
  return found ? Number(found[1]) * 100 + Number((found[2] ?? "").padEnd(2, "0")) : null;
}

/** The rate typed in `field`, or null when it is not a number within its bounds and on its step. */
export function readRate(field: RateField, text: string): number | null {
  const { max, step } = RATE_RULES[field];
  const bps = readPercent(text);
  return bps !== null && bps <= max && bps % step === 0 ? bps : null;
}

/** The reason as the API keeps it: trimmed, spaces collapsed. */
export const tidyPricingReason = (value: string) => value.trim().replace(/\s+/g, " ");

/** Why `value` cannot be sent as the reason: its length, or a character the journal would not show. */
export function pricingReasonError(value: string): "length" | "hidden" | null {
  const text = tidyPricingReason(value);
  if (/[\p{Cc}\p{Cf}]/u.test(text)) return "hidden";
  const length = charLength(text);
  return length >= PRICING_REASON.min && length <= PRICING_REASON.max ? null : "length";
}

export type PricingSettingsRead = { kind: "refused" } | { kind: "ready"; settings: PricingSettings };

/**
 * « Réglages », from `@Roles('ADMIN')` with the visitor's cookies (server side). Refused (404 to anyone
 * but an admin, 403 without the second factor, story 10-07): the layout's gate shows the 404 or the code screen.
 */
export async function getPricingSettings(client: ApiClient): Promise<PricingSettingsRead> {
  const { data, response } = await client.GET("/v1/admin/settings/pricing", { cache: "no-store" });
  if (ADMIN_REFUSALS.has(response.status)) return { kind: "refused" };
  if (!data) throw new Error(`GET /v1/admin/settings/pricing failed with status ${response.status}`);
  return { kind: "ready", settings: data };
}

export type PricingChange = Rates & { reason: string; basedOnId: string | null };

export type PricingOutcome =
  | { ok: true; settings: PricingSettings }
  /** The rates changed since the form was opened: `settings` holds those of now. */
  | { ok: false; error: "stale"; settings: PricingSettings }
  | { ok: false; error: "unchanged" | "signedOut" | "failed" };

type Refusal = { error?: { code?: string; details?: unknown } } | null;

/** Saves the rates, with the reason the journal keeps (browser side). */
export async function savePricing(change: PricingChange, send: typeof fetch = fetch): Promise<PricingOutcome> {
  try {
    const res = await fetchWithSession(
      "/api/v1/admin/settings/pricing",
      { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...change, reason: tidyPricingReason(change.reason) }) },
      send,
    );
    if (res.ok) return { ok: true, settings: (await res.json()) as PricingSettings };
    if (await refusedByAdminGate(res)) return { ok: false, error: "signedOut" };
    const body = (await res.json().catch(() => null)) as Refusal;
    if (body?.error?.code === "PRICING_UNCHANGED") return { ok: false, error: "unchanged" };
    const settings = body?.error?.details as PricingSettings | undefined;
    if (body?.error?.code === "PRICING_STALE" && settings && RATE_FIELDS.every((field) => Number.isInteger(settings[field])))
      return { ok: false, error: "stale", settings };
    return { ok: false, error: "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}
