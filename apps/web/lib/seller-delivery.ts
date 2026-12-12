import type { DeliveryZone, OrdersPause, PickupDay, SellerDelivery } from "@binah/openapi-client";
import { DELIVERY_RULES, districtKey, tidyDistrict } from "@binah/shared";
import type { ContactReason } from "./plain-text-guard";
import { refusedContact } from "./seller-listings";
import { fetchWithSession } from "./session-client";

/**
 * « Réglages » › Livraison, Retrait & horaires in the browser (story 07-03): the zone editor's
 * values, its checks (the API decides, `apps/api/src/shops/delivery-rules.ts`), and the three
 * writes through the site's own origin (`PUT /api/v1/seller/delivery/*`). The API reads the shop
 * from the session's cookies, never from an id sent here.
 */

/** What the zone editor holds: districts as one line, the fee as typed. */
export type ZoneValues = {
  districts: string;
  restOfCity: boolean;
  city: DeliveryZone["city"];
  carrier: DeliveryZone["carrier"];
  carrierName: string;
  delay: DeliveryZone["delay"];
  fee: string;
};

export const EMPTY_ZONE: ZoneValues = { districts: "", restOfCity: false, city: "YAOUNDE", carrier: "SELLER", carrierName: "", delay: "NEXT_DAY", fee: "" };

export function zoneValues(zone: DeliveryZone): ZoneValues {
  return { ...zone, districts: zone.districts.join(", "), fee: String(zone.feeXaf) };
}

/** « Bastos, Nlongkak » → the districts, tidied, empties dropped. */
export function districtsOf(line: string): string[] {
  return line
    .split(",")
    .map(tidyDistrict)
    .filter((d) => d.length > 0);
}

/** Keys of `sellerSettings.zone.errors`. */
export type ZoneError = "districtsMissing" | "districtsTooMany" | "districtLong" | "districtTwice" | "carrierMissing" | "carrierLong" | "fee";
export type ZoneErrors = Partial<Record<"districts" | "carrierName" | "fee", ZoneError>>;

/** The zone's own rules, checked first; `others` are the shop's other zones (a district once). */
export function checkZone(values: ZoneValues, others: DeliveryZone[]): ZoneErrors {
  const errors: ZoneErrors = {};
  const districts = districtsOf(values.districts);
  if (!values.restOfCity) {
    const keys = districts.map(districtKey);
    const taken = new Set(others.filter((z) => z.city === values.city).flatMap((z) => z.districts.map(districtKey)));
    if (!districts.length) errors.districts = "districtsMissing";
    else if (districts.length > DELIVERY_RULES.districtsMax) errors.districts = "districtsTooMany";
    else if (districts.some((d) => Array.from(d).length > DELIVERY_RULES.districtMax)) errors.districts = "districtLong";
    else if (new Set(keys).size !== keys.length || keys.some((k) => taken.has(k))) errors.districts = "districtTwice";
  } else if (others.some((z) => z.restOfCity && z.city === values.city)) errors.districts = "districtTwice";
  const name = values.carrierName.trim().replace(/\s+/g, " ");
  if (!name) errors.carrierName = "carrierMissing";
  else if (Array.from(name).length > DELIVERY_RULES.carrierNameMax) errors.carrierName = "carrierLong";
  const fee = Number(values.fee.replace(/[\s  ]/g, ""));
  if (!/^\s*[\d\s  ]+\s*$/.test(values.fee) || !Number.isInteger(fee) || fee < DELIVERY_RULES.feeMin || fee > DELIVERY_RULES.feeMax) errors.fee = "fee";
  return errors;
}

/** The zone as the API keeps it (only once `checkZone` found nothing). */
export function zoneOf(values: ZoneValues): DeliveryZone {
  return {
    districts: values.restOfCity ? [] : districtsOf(values.districts),
    restOfCity: values.restOfCity,
    city: values.city,
    carrier: values.carrier,
    carrierName: values.carrierName.trim().replace(/\s+/g, " "),
    delay: values.delay,
    feeXaf: Number(values.fee.replace(/[\s  ]/g, "")),
  };
}

/**
 * Keys of `sellerSettings.save.errors`; `invalid` shows the API's own French message; `contact`
 * is a note or a district refused for a contact detail (story 14-02), said with `contactGuard.<reason>`.
 */
export type SaveError = "invalid" | "districtTwice" | "notApproved" | "signedOut" | "failed";
export type SaveResult =
  | { ok: true; delivery: SellerDelivery }
  | { ok: false; error: SaveError; message?: string }
  | { ok: false; error: "contact"; reason: ContactReason };

type ApiErrorBody = { error?: { code?: string; message?: string; details?: unknown } };

/** The field a contact detail is refused in: a note, or a zone's districts (`zones.<n>.districts`). */
function contactField(path: "zones" | "pickup" | "pause", details: unknown): string {
  if (path === "pickup") return "note";
  if (path === "pause") return "pause.note";
  const fields = Array.isArray(details) ? (details as { field?: unknown }[]).map((detail) => detail?.field) : [];
  return fields.find((field): field is string => typeof field === "string" && /^zones\.\d+\.districts$/.test(field)) ?? "zones.districts";
}

async function save(path: "zones" | "pickup" | "pause", body: unknown, send: typeof fetch): Promise<SaveResult> {
  let res: Response;
  try {
    res = await fetchWithSession(
      `/api/v1/seller/delivery/${path}`,
      { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
      send,
    );
  } catch {
    return { ok: false, error: "failed" };
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (res.ok && json) return { ok: true, delivery: json as SellerDelivery };
  if (res.status === 401) return { ok: false, error: "signedOut" };
  if (res.status === 403) return { ok: false, error: "notApproved" };
  const error = (json as ApiErrorBody | null)?.error;
  if (res.status === 400 && error?.code === "DISTRICT_TWICE") return { ok: false, error: "districtTwice", message: error.message };
  const contact = res.status === 400 ? refusedContact(error?.details, contactField(path, error?.details)) : undefined;
  if (contact) return { ok: false, error: "contact", reason: contact.slice("contact:".length) as ContactReason };
  if (res.status === 400) return { ok: false, error: "invalid", message: error?.message };
  return { ok: false, error: "failed" };
}

/** The whole ordered list of zones, replacing the shop's. */
export function saveZones(zones: DeliveryZone[], send: typeof fetch = fetch): Promise<SaveResult> {
  return save("zones", { zones }, send);
}

/** The pickup note and the weekly hours. */
export function savePickup(note: string | null, hours: PickupDay[], send: typeof fetch = fetch): Promise<SaveResult> {
  return save("pickup", { note: note?.trim() ? note : null, hours }, send);
}

/** The pause of orders, or null to lift it. */
export function savePause(pause: OrdersPause | null, send: typeof fetch = fetch): Promise<SaveResult> {
  return save("pause", { pause }, send);
}

/** « 09:00 » ↔ 540: the time inputs of the hours editor. */
export function timeOf(minutes: number): string {
  if (minutes >= 1440) return "24:00";
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function minutesOf(time: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes <= 1440 && Number(match[2]) < 60 ? minutes : null;
}

/** Half-hours of the day, « 00:00 » to « 24:00 »: the hours editor's choices. */
export const HALF_HOURS: number[] = Array.from({ length: 49 }, (_, i) => i * 30);

const DOUALA = "Africa/Douala";

/** Today in Douala, « YYYY-MM-DD » (the API's calendar, `delivery-rules.ts`). */
export function doualaToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: DOUALA, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** `date` and the `count` days after it, « YYYY-MM-DD ». */
export function daysFrom(date: string, count: number): string[] {
  const start = Date.parse(`${date}T00:00:00Z`);
  return Array.from({ length: count + 1 }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10));
}

/** The pause's own rule, as the API checks it: from ≤ until, until within 60 days of today. */
export function pauseValid(from: string, until: string, today: string): boolean {
  const last = daysFrom(today, DELIVERY_RULES.pauseDaysMax).at(-1) ?? today;
  return from <= until && until >= today && until <= last;
}
