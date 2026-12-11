/**
 * How a shop hands its books over (story 07-03, decided by the owner on 07/12/2026): delivery
 * zones, pickup in the shop, a pause of orders. One source for the settings page and the book
 * page; the API holds the same bounds in `apps/api/src/shops/delivery-rules.ts` (its build does
 * not compile this package; delivery-rules.spec.ts checks they agree).
 */
export const DELIVERY_RULES = {
  /** At most this many zones per shop. */
  zonesMax: 12,
  /** A zone lists 1–30 districts (or is « Reste de <ville> »), each 1–40 characters. */
  districtsMax: 30,
  districtMax: 40,
  /** « Serge », « Yango Delivery », « agence de voyage »: 1–60 characters. */
  carrierNameMax: 60,
  /** The zone's fee, whole CFA francs. */
  feeMin: 0,
  feeMax: 50_000,
  /** « en face de la pharmacie, à l'étage » and the pause's note: at most 120 characters. */
  noteMax: 120,
  /** A pause ends at most 60 days from today. */
  pauseDaysMax: 60,
  /** Pickup offers the next 3 open half-days. */
  pickupSlots: 3,
} as const;

/** The four delays a zone may promise, in the order the settings list them. */
export const DELIVERY_DELAYS = ["SAME_DAY", "NEXT_DAY", "WITHIN_48H", "THREE_TO_FOUR_DAYS"] as const;
export type DeliveryDelay = (typeof DELIVERY_DELAYS)[number];

/** Who delivers: the shop's own deliverer, or a named partner. */
export const DELIVERY_CARRIERS = ["SELLER", "PARTNER"] as const;
export type DeliveryCarrier = (typeof DELIVERY_CARRIERS)[number];

/** Monday is 1, Sunday 7 (ISO), as `PickupHours.weekday`. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

/** Midday splits a day into its two half-days (minutes from midnight). */
export const MIDDAY = 12 * 60;

/** « 9 h », « 17 h 30 »: minutes from midnight in French typography. */
export function formatHour(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

/** « 9 h – 19 h ». */
export function formatHours(from: number, to: number): string {
  return `${formatHour(from)} – ${formatHour(to)}`;
}

const WEEKDAY_NAMES = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"] as const;

/** One pickup half-day as the API answers it. */
export type PickupSlot = { date: string; weekday: number; today: boolean; from: number; to: number };

/** « Aujourd'hui · 17 h 30 – 19 h », « Samedi · 9 h – 12 h ». */
export function pickupSlotLabel(slot: PickupSlot): string {
  const day = slot.today ? "Aujourd’hui" : WEEKDAY_NAMES[slot.weekday - 1];
  return `${day} · ${formatHours(slot.from, slot.to)}`;
}

/** A district as the seller typed it, trimmed, inner spaces collapsed. */
export function tidyDistrict(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

/** Two districts are the same when they read alike without case or accents (« Etoa-Meki » = « étoa-méki »). */
export function districtKey(value: string): string {
  return tidyDistrict(value)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}
