/**
 * How a shop hands its books over (story 07-03, decided by the owner on 07/12/2026): the bounds of
 * its delivery zones, its pickup half-days and its pause, computed in Africa/Douala. Pure: the
 * service and `deliveryOptions` read the rows and hand them here. The web keeps the same bounds in
 * `packages/shared/src/delivery.ts` (delivery-rules.spec.ts checks they agree).
 */

export const ZONES_MAX = 12;
export const DISTRICTS_MAX = 30;
export const DISTRICT_MAX = 40;
export const CARRIER_NAME_MAX = 60;
export const FEE_MIN_XAF = 0;
export const FEE_MAX_XAF = 50_000;
export const DELIVERY_NOTE_MAX = 120;
export const PAUSE_DAYS_MAX = 60;
export const PICKUP_SLOTS = 3;
/** Midday splits a day into its morning and afternoon (minutes from midnight). */
export const MIDDAY = 12 * 60;
export const DAY_MINUTES = 24 * 60;

/** The platform's time zone: dates and hours are read there. */
export const TIME_ZONE = 'Africa/Douala';

/** A district as the seller typed it: trimmed, inner spaces collapsed. */
export function tidyDistrict(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/** Two districts are the same when they read alike without case or accents (as `unaccent(lower())`). */
export function districtKey(value: string): string {
  return tidyDistrict(value).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** What `twiceNamed` reads of a zone. */
export type ZoneCoverage = { districts: string[]; restOfCity: boolean; city: string };

/**
 * The first district (or « Reste de <ville> ») a shop's zones name twice, or null: a reader's
 * district must select one zone, one fee.
 */
export function twiceNamed(zones: ZoneCoverage[]): string | null {
  const seen = new Set<string>();
  for (const zone of zones) {
    const keys = zone.restOfCity ? [`*${zone.city}`] : zone.districts.map((d) => `${zone.city}:${districtKey(d)}`);
    for (const [i, key] of keys.entries()) {
      if (seen.has(key)) return zone.restOfCity ? zone.city : tidyDistrict(zone.districts[i] ?? key);
      seen.add(key);
    }
  }
  return null;
}

/** A moment as read in Douala: its date (`YYYY-MM-DD`), weekday (1 = Monday … 7) and minutes from midnight. */
export type LocalMoment = { date: string; weekday: number; minutes: number };

const PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function inDouala(now: Date): LocalMoment {
  const parts = Object.fromEntries(PARTS.formatToParts(now).map((p) => [p.type, p.value]));
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return { date, weekday: weekdayOf(date), minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

/** 1 = Monday … 7 = Sunday, of a calendar date. */
export function weekdayOf(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

/** The calendar date `days` after `date`. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** One open day of the week. */
export type OpenDay = { weekday: number; opensAt: number; closesAt: number };

/** A pickup half-day: its date, weekday, whether it is today, and its hours (minutes from midnight). */
export type PickupSlot = { date: string; weekday: number; today: boolean; from: number; to: number };

/** The half-days of an open day: the morning up to midday, the afternoon from it (one side alone when the day is). */
function halfDays(day: OpenDay): Array<[number, number]> {
  const slots: Array<[number, number]> = [];
  if (day.opensAt < MIDDAY) slots.push([day.opensAt, Math.min(day.closesAt, MIDDAY)]);
  if (day.closesAt > MIDDAY) slots.push([Math.max(day.opensAt, MIDDAY), day.closesAt]);
  return slots;
}

/**
 * The next `PICKUP_SLOTS` open half-days from `now` (owner's decision of 07/12/2026). Today's start
 * at the next quarter hour: a half-day already over, or ending then, is skipped. None when the
 * shop opens no day.
 */
export function pickupSlots(hours: OpenDay[], now: Date): PickupSlot[] {
  const byDay = new Map(hours.map((h) => [h.weekday, h]));
  const here = inDouala(now);
  const nextQuarter = Math.ceil(here.minutes / 15) * 15;
  const slots: PickupSlot[] = [];
  for (let offset = 0; offset < 22 && slots.length < PICKUP_SLOTS && byDay.size; offset++) {
    const date = addDays(here.date, offset);
    const weekday = weekdayOf(date);
    const day = byDay.get(weekday);
    if (!day) continue;
    for (const [start, end] of halfDays(day)) {
      const from = offset === 0 ? Math.max(start, nextQuarter) : start;
      if (from >= end) continue;
      slots.push({ date, weekday, today: offset === 0, from, to: end });
      if (slots.length === PICKUP_SLOTS) break;
    }
  }
  return slots;
}

/** A shop's pause of orders: both ends included, dates in Douala. */
export type Pause = { from: string; until: string; note: string | null };

/** Whether `pause` covers today (in Douala). */
export function pausedNow(pause: Pause | null, now: Date): boolean {
  if (!pause) return false;
  const today = inDouala(now).date;
  return pause.from <= today && today <= pause.until;
}

/** Why `pause` cannot be saved today, in French, or null: from ≤ until, until not past and at most 60 days ahead. */
export function pauseProblem(pause: Pause, now: Date): string | null {
  const today = inDouala(now).date;
  if (pause.from > pause.until) return 'La fin de la pause doit venir après son début.';
  if (pause.until < today) return 'La pause doit finir aujourd’hui ou plus tard.';
  if (pause.until > addDays(today, PAUSE_DAYS_MAX)) return `La pause ne peut pas dépasser ${PAUSE_DAYS_MAX} jours à partir d’aujourd’hui.`;
  return null;
}

/** The calendar date of a `@db.Date` column, as Prisma returns it (midnight UTC). */
export function dateOf(value: Date): string {
  return value.toISOString().slice(0, 10);
}
