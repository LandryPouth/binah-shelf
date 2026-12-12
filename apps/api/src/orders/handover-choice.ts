import type { City, DeliveryCarrier, DeliveryDelay, HandoverMode } from '../generated/prisma/enums.js';
import { type CheckoutDeliveryOptions, districtKey, type PickupSlot } from '../shops/public/index.js';
import { formatCalendarDay } from '../common/format.js';

/**
 * How a reader receives an order (story 07-04): their choice checked against the shop's options
 * as they are now, and the snapshot the order keeps (§10.2). Pure: the service reads the options
 * (`shops/public`'s `checkoutOptions`) and hands them here. The fee is the zone's, never the
 * client's: a fee, a zone, a district or a slot that no longer matches is `{ ok: false }`, which
 * the service answers with 409 HANDOVER_CHANGED and the current options.
 */

export type CheckoutOptions = CheckoutDeliveryOptions;

/** Who receives the books: a name and a Cameroon number already in E.164. */
export type Recipient = { name: string; phone: string };

/** Where to deliver: the city comes from the saved address, or from the zone for a new one. */
export type DeliveryPlace = { city: City; district: string; addressLine: string; landmark: string | null };

export type HandoverChoice =
  | { mode: 'CUSTOMER_PICKUP'; slot: string; feeXaf: number; recipient: Recipient }
  | { mode: 'SELLER_DELIVERY' | 'SELLER_PARTNER_DELIVERY'; zoneId: string; feeXaf: number; recipient: Recipient; place: DeliveryPlace };

/** What the order copies of its handover (the `Order` columns of story 07-04). */
export type HandoverSnapshot = {
  zoneLabel: string | null;
  carrier: DeliveryCarrier | null;
  carrierName: string | null;
  delayLabel: string | null;
  /** The same facts as data (story 12-08), read in the reader's language: the zone's delay… */
  delay: DeliveryDelay | null;
  /** …the city whose rest the zone covered (null for a zone of named districts: proper nouns)… */
  restOfCity: City | null;
  recipientName: string;
  recipientPhone: string;
  district: string | null;
  addressLine: string | null;
  landmark: string | null;
  pickupAddress: string | null;
  pickupSlot: string | null;
  /** …and the pickup half-day: its day (YYYY-MM-DD, Douala) and minutes since midnight. */
  pickupDay: string | null;
  pickupFrom: number | null;
  pickupTo: number | null;
};

export type HandoverDecision = { ok: true; mode: HandoverMode; feeXaf: number; snapshot: HandoverSnapshot } | { ok: false };

/** The delivery mode of a zone's carrier. */
export const MODE_OF_CARRIER: Record<DeliveryCarrier, Exclude<HandoverMode, 'CUSTOMER_PICKUP'>> = {
  SELLER: 'SELLER_DELIVERY',
  PARTNER: 'SELLER_PARTNER_DELIVERY',
};

export const CITY_NAMES: Record<City, string> = {
  YAOUNDE: 'Yaoundé',
  DOUALA: 'Douala',
  KRIBI: 'Kribi',
  LIMBE: 'Limbé',
  BUEA: 'Buea',
  BAFANG: 'Bafang',
  BAFOUSSAM: 'Bafoussam',
};

/** The words of the web's `book.receive.delays`, frozen on the order. */
const DELAY_LABELS: Record<DeliveryDelay, string> = {
  SAME_DAY: 'Aujourd’hui',
  NEXT_DAY: 'Demain',
  WITHIN_48H: 'Sous 48 h',
  THREE_TO_FOUR_DAYS: '3 à 4 jours',
};

const WEEKDAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'] as const;
const MIDDAY = 12 * 60;

/**
 * A pickup half-day's key: its date and side (« 2026-12-12-am »). Today's morning starts at the
 * next quarter hour, so its `from` moves while the page is open; its key does not.
 */
export function slotKey(slot: PickupSlot): string {
  return `${slot.date}-${slot.to <= MIDDAY ? 'am' : 'pm'}`;
}

function hour(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** « Samedi 12 déc. · 9 h – 12 h », « Aujourd’hui 12 déc. · 14 h 15 – 19 h ». */
export function slotLabel(slot: PickupSlot): string {
  const name = slot.today ? 'Aujourd’hui' : WEEKDAYS[slot.weekday - 1];
  return `${name} ${formatCalendarDay('fr', slot.date)} · ${hour(slot.from)} – ${hour(slot.to)}`;
}

/** « Bastos, Nlongkak » or « Reste de Yaoundé ». */
export function zoneLabel(zone: { districts: string[]; restOfCity: boolean; city: City }): string {
  return zone.restOfCity ? `Reste de ${CITY_NAMES[zone.city]}` : zone.districts.join(', ');
}

/** Whether `zone` is the one that serves `district` of `city`: named by it, or its city's rest when no other zone names it. */
export function zoneServes(zones: CheckoutOptions['zones'], zone: CheckoutOptions['zones'][number], city: City, district: string): boolean {
  if (zone.city !== city) return false;
  const key = districtKey(district);
  const named = (z: CheckoutOptions['zones'][number]) => !z.restOfCity && z.city === city && z.districts.some((d) => districtKey(d) === key);
  if (!zone.restOfCity) return named(zone);
  return !zones.some(named);
}

export function decideHandover(options: CheckoutOptions, choice: HandoverChoice, _now: Date): HandoverDecision {
  const recipient = { recipientName: choice.recipient.name, recipientPhone: choice.recipient.phone };
  if (choice.mode === 'CUSTOMER_PICKUP') {
    const slot = options.pickup.slots.find((s) => slotKey(s) === choice.slot);
    if (!slot || choice.feeXaf !== 0) return { ok: false };
    const { address, note, district } = options.pickup;
    return {
      ok: true,
      mode: 'CUSTOMER_PICKUP',
      feeXaf: 0,
      snapshot: {
        zoneLabel: null,
        carrier: null,
        carrierName: null,
        delayLabel: null,
        delay: null,
        restOfCity: null,
        ...recipient,
        district: null,
        addressLine: null,
        landmark: null,
        pickupAddress: [address ?? district, note].filter(Boolean).join(' · '),
        pickupSlot: slotLabel(slot),
        pickupDay: slot.date,
        pickupFrom: slot.from,
        pickupTo: slot.to,
      },
    };
  }
  const zone = options.zones.find((z) => z.id === choice.zoneId);
  if (!zone || MODE_OF_CARRIER[zone.carrier] !== choice.mode || zone.feeXaf !== choice.feeXaf) return { ok: false };
  if (!zoneServes(options.zones, zone, choice.place.city, choice.place.district)) return { ok: false };
  return {
    ok: true,
    mode: choice.mode,
    feeXaf: zone.feeXaf,
    snapshot: {
      zoneLabel: zoneLabel(zone),
      carrier: zone.carrier,
      carrierName: zone.carrierName,
      delayLabel: DELAY_LABELS[zone.delay],
      delay: zone.delay,
      restOfCity: zone.restOfCity ? zone.city : null,
      ...recipient,
      district: choice.place.district,
      addressLine: choice.place.addressLine,
      landmark: choice.place.landmark,
      pickupAddress: null,
      pickupSlot: null,
      pickupDay: null,
      pickupFrom: null,
      pickupTo: null,
    },
  };
}
