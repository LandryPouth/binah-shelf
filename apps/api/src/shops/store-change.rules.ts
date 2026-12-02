import type { City, StoreActivityType, StoreSpeciality } from '../generated/prisma/enums.js';
import { StoreSpeciality as Specialities } from '../generated/prisma/enums.js';
import { charLength } from '../common/validation/char-length.js';
import { SHOP_ADDRESS_MAX, SHOP_DISTRICT_MAX, SHOP_NAME_MAX, SHOP_TAGLINE_MAX } from './shop-application.dto.js';

/**
 * A change to an approved shop (story 03-07): the fields a change request may hold, in the
 * storefront's order (`STORE_CHANGE_RULES.fields` of packages/shared; shop-rules.spec.ts checks
 * they agree). The slug is not one of them: it never changes, so shared links stay valid.
 */
export const STORE_CHANGE_FIELDS = ['name', 'tagline', 'about', 'city', 'district', 'address', 'hours', 'specialities', 'activityType'] as const;
export type StoreChangeField = (typeof STORE_CHANGE_FIELDS)[number];

/** Same bounds as `STORE_CHANGE_RULES` of packages/shared. */
export const STORE_ABOUT_MAX = 1000;
export const STORE_HOURS_MAX = 120;

/** In « À propos », a control or format character other than the line break (`STORE_ABOUT_FORBIDDEN`, the same pattern). */
export const STORE_ABOUT_FORBIDDEN = /(?!\n)[\p{Cc}\p{Cf}]/u;

/** « À propos » as it is kept (`tidyAbout` of packages/shared, the same steps). */
export function tidyAbout(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v\u00a0]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** What a reader reads of a shop, as a change request may change it. `about` and `hours` may be empty (null). */
export interface StoreProfile {
  name: string;
  tagline: string | null;
  about: string | null;
  city: City;
  district: string;
  address: string | null;
  hours: string | null;
  specialities: StoreSpeciality[];
  activityType: StoreActivityType | null;
}

export type StoreChanges = Partial<StoreProfile>;

/** The columns of `StoreProfile`, read by name. */
export const PROFILE_COLUMNS = {
  name: true,
  tagline: true,
  about: true,
  city: true,
  district: true,
  address: true,
  hours: true,
  specialities: true,
  activityType: true,
} as const;

/** The specialities in the board's order, once each: the order of the taps never counts as a change. */
export function inBoardOrder(specialities: readonly StoreSpeciality[]): StoreSpeciality[] {
  return Object.values(Specialities).filter((s) => specialities.includes(s));
}

function same<K extends StoreChangeField>(field: K, a: StoreProfile[K] | undefined, b: StoreProfile[K] | undefined): boolean {
  if (field === 'specialities') return inBoardOrder((a ?? []) as StoreSpeciality[]).join() === inBoardOrder((b ?? []) as StoreSpeciality[]).join();
  return (a ?? null) === (b ?? null);
}

/**
 * The fields of `changes` that differ from `live`, in the storefront's order: what a request
 * holds, and what an approval writes (a value already live is skipped).
 */
export function changedFields(live: StoreProfile, changes: StoreChanges): StoreChanges {
  const out: Record<string, unknown> = {};
  for (const field of STORE_CHANGE_FIELDS) {
    if (!(field in changes) || changes[field] === undefined) continue;
    if (!same(field, live[field], changes[field])) out[field] = field === 'specialities' ? inBoardOrder(changes.specialities!) : changes[field];
  }
  return out as StoreChanges;
}

/** The values of `fields` in `profile`: the journal's « before ». */
export function pick(profile: StoreProfile, fields: StoreChanges): StoreChanges {
  return Object.fromEntries(Object.keys(fields).map((field) => [field, profile[field as StoreChangeField]])) as StoreChanges;
}

/** Each text a change may write, with its bounds in characters as the database counts them. */
const TEXT_BOUNDS = {
  name: [1, SHOP_NAME_MAX],
  tagline: [1, SHOP_TAGLINE_MAX],
  about: [1, STORE_ABOUT_MAX],
  district: [1, SHOP_DISTRICT_MAX],
  address: [1, SHOP_ADDRESS_MAX],
  hours: [1, STORE_HOURS_MAX],
} as const satisfies Partial<Record<StoreChangeField, readonly [number, number]>>;

/**
 * The fields of `changes` the shop's columns would refuse (length, a line break in the hours):
 * none for a request the DTO let through; checked again before an approval writes, so a request
 * stored under older rules gets a clear answer, never a failed write. `about` and `hours` may be null.
 */
export function unfitFields(changes: StoreChanges): StoreChangeField[] {
  return (Object.keys(TEXT_BOUNDS) as (keyof typeof TEXT_BOUNDS)[]).filter((field) => {
    const value = changes[field];
    if (value === undefined || (value === null && (field === 'about' || field === 'hours'))) return false;
    if (typeof value !== 'string') return true;
    const [min, max] = TEXT_BOUNDS[field];
    const length = charLength(value);
    return length < min || length > max || (field === 'hours' && /[\n\r\t]/.test(value));
  });
}
