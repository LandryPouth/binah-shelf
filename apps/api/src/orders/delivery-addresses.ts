import type { Prisma } from '../generated/prisma/client.js';
import type { City } from '../generated/prisma/enums.js';
import { districtKey } from '../shops/public/index.js';
import { SAVED_ADDRESSES_MAX, type SavedAddressDto } from './checkout.dto.js';

/*
 * A reader's saved delivery addresses (story 07-04), owned by `orders`: saved by the order that
 * uses one, never by a route of their own. Every call is keyed on the session's user, inside the
 * order's transaction (under the account's and the cart's locks, so the cap of 5 holds).
 * Personal data: never logged.
 */

type Tx = Prisma.TransactionClient;

export const ADDRESS_SELECT = {
  id: true,
  label: true,
  recipientName: true,
  phone: true,
  city: true,
  district: true,
  addressLine: true,
  landmark: true,
  phoneVerifiedAt: true,
} as const satisfies Prisma.DeliveryAddressSelect;

export type SavedAddress = Prisma.DeliveryAddressGetPayload<{ select: typeof ADDRESS_SELECT }>;

/** A new address as the order saves it (phone already E.164). */
export type NewAddress = { label: string; recipientName: string; phone: string; city: City; district: string; addressLine: string; landmark: string | null };

/** The reader's saved addresses, last used first. */
export async function savedAddresses(db: Tx, userId: string): Promise<SavedAddressDto[]> {
  const rows = await db.deliveryAddress.findMany({ where: { userId }, select: ADDRESS_SELECT, orderBy: [{ lastUsedAt: 'desc' }, { id: 'asc' }] });
  return rows.map(({ phoneVerifiedAt: _verified, ...address }) => address);
}

/** The reader's own address `id`, or null (unknown, or another reader's: the same answer). */
export function ownAddress(db: Tx, userId: string, id: string): Promise<SavedAddress | null> {
  return db.deliveryAddress.findFirst({ where: { id, userId }, select: ADDRESS_SELECT });
}

/** Marks a saved address as just used: it comes first at the next checkout. */
export async function touchAddress(db: Tx, id: string, now: Date): Promise<void> {
  await db.deliveryAddress.update({ where: { id }, data: { lastUsedAt: now } });
}

const sameAddress = (a: NewAddress, b: SavedAddress) =>
  a.city === b.city &&
  districtKey(a.district) === districtKey(b.district) &&
  a.addressLine.toLowerCase() === b.addressLine.toLowerCase() &&
  a.phone === b.phone &&
  a.recipientName.toLowerCase() === b.recipientName.toLowerCase();

/**
 * Saves `address` for the reader, or touches the same one already saved. At most
 * `SAVED_ADDRESSES_MAX`: a sixth replaces the least recently used one. Returns the saved row.
 */
export async function saveAddress(db: Tx, userId: string, address: NewAddress, now: Date): Promise<SavedAddress> {
  const saved = await db.deliveryAddress.findMany({ where: { userId }, select: { ...ADDRESS_SELECT, lastUsedAt: true }, orderBy: [{ lastUsedAt: 'asc' }, { id: 'asc' }] });
  const same = saved.find((row) => sameAddress(address, row));
  if (same) {
    const { lastUsedAt: _used, ...row } = same;
    await touchAddress(db, same.id, now);
    // The same place and person: a new landmark or label replaces the old one.
    if (row.landmark !== address.landmark || row.label !== address.label) {
      return db.deliveryAddress.update({ where: { id: same.id }, data: { landmark: address.landmark, label: address.label }, select: ADDRESS_SELECT });
    }
    return row;
  }
  const extra = saved.length - SAVED_ADDRESSES_MAX + 1;
  if (extra > 0) await db.deliveryAddress.deleteMany({ where: { id: { in: saved.slice(0, extra).map((row) => row.id) }, userId } });
  return db.deliveryAddress.create({ data: { ...address, userId, lastUsedAt: now, createdAt: now }, select: ADDRESS_SELECT });
}

/** Inside identity's account deletion (`AccountDeletionHooks`): every saved address of the account. */
export async function forgetAddresses(db: Tx, userId: string): Promise<void> {
  await db.deliveryAddress.deleteMany({ where: { userId } });
}
