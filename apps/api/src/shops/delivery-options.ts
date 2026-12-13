import type { PrismaClient } from '../generated/prisma/client.js';
import type { City, DeliveryDelay } from '../generated/prisma/enums.js';
import { dateOf, type Pause, pausedNow, type PickupSlot, pickupSlots } from './delivery-rules.js';
import { districtGrid, type DistrictGrid, type ZonedDistrictGrid } from './district-grid.js';

/**
 * What a reader may know of how a shop hands its books over (story 07-03), for `orders` (07-04)
 * and the book page: the modes, fees, delays and districts, the pickup address (already public on
 * the storefront) and the pause, and the price of each district (story 07-08). The shop delivers
 * itself: there is no carrier to tell (owner's decision of 12/12/2026), nor any number.
 */

type Db = Pick<PrismaClient, 'store'>;

/** A zone as a reader picks it. */
export type ZoneOption = { position: number; districts: string[]; restOfCity: boolean; city: City; delay: DeliveryDelay; feeXaf: number };

/** Every mode a reader can pick at a shop, now. */
export type DeliveryOptions = {
  zones: ZoneOption[];
  /** The price of each named district and of each city's rest (story 07-08). */
  grid: DistrictGrid;
  /** Pickup is always offered, at the shop's address (owner's decision of 07/12/2026). */
  pickup: { address: string | null; district: string; city: City; note: string | null; slots: PickupSlot[] };
  /** The pause covering today, or null. */
  paused: Pause | null;
};

/** What the book page shows of a shop's offer: « Livraison dès 1 000 F · Retrait gratuit », and its drawer. */
export type OfferHandover = {
  deliveryFromXaf: number | null;
  pickup: boolean;
  zones: ZoneOption[];
  /** « Bastos · Demain · 1 000 F », then « Autres quartiers de Yaoundé · 2 000 F » (story 07-08). */
  grid: DistrictGrid;
  pickupAddress: string | null;
  pickupNote: string | null;
  pausedUntil: string | null;
};

const SELECT = {
  id: true,
  address: true,
  district: true,
  city: true,
  pickupNote: true,
  ordersPausedFrom: true,
  ordersPausedUntil: true,
  ordersPausedNote: true,
  deliveryZones: {
    select: { position: true, districts: true, restOfCity: true, city: true, delay: true, feeXaf: true },
    orderBy: { position: 'asc' },
  },
} as const;

function pauseOf(shop: { ordersPausedFrom: Date | null; ordersPausedUntil: Date | null; ordersPausedNote: string | null }, now: Date): Pause | null {
  if (!shop.ordersPausedFrom || !shop.ordersPausedUntil) return null;
  const pause = { from: dateOf(shop.ordersPausedFrom), until: dateOf(shop.ordersPausedUntil), note: shop.ordersPausedNote };
  return pausedNow(pause, now) ? pause : null;
}

/**
 * The last day (« 2026-12-26 ») of the pause covering `now` at the shop `storeId`, or null: what
 * the cart refuses a copy on (`SHOP_PAUSED`, story 07-03). A pause past or to come is null.
 * Precondition: the caller has already checked the copy is public (its shop approved). This reads
 * the pause of any shop, so calling it first would name the pause of a shop not approved
 * (guarded by `test/cart.e2e-spec.ts`, review 07-03 round 2).
 */
export async function ordersPausedUntil(db: Db, storeId: string, now: Date): Promise<string | null> {
  const shop = await db.store.findUnique({
    where: { id: storeId },
    select: { ordersPausedFrom: true, ordersPausedUntil: true, ordersPausedNote: true },
  });
  return shop ? (pauseOf(shop, now)?.until ?? null) : null;
}

/** A zone as the checkout reads it (story 07-04): with its id. */
export type CheckoutZone = ZoneOption & { id: string };

/**
 * The options of `deliveryOptions`, with each zone's id (a reader's choice names it; the settings
 * write the zones anew on each save, so an id read before a change no longer exists), in the
 * zones and in the grid.
 */
export type CheckoutDeliveryOptions = Omit<DeliveryOptions, 'zones' | 'grid'> & { zones: CheckoutZone[]; grid: ZonedDistrictGrid };

/** The checkout's options at the approved shop `storeId` at `now` (story 07-04); null when there is no such approved shop. */
export async function checkoutOptions(db: Db, storeId: string, now: Date): Promise<CheckoutDeliveryOptions | null> {
  const shop = await db.store.findFirst({
    where: { id: storeId, status: 'APPROVED' },
    select: {
      ...SELECT,
      deliveryZones: { select: { ...SELECT.deliveryZones.select, id: true }, orderBy: { position: 'asc' } },
      pickupHours: { select: { weekday: true, opensAt: true, closesAt: true } },
    },
  });
  if (!shop) return null;
  return {
    zones: shop.deliveryZones,
    grid: districtGrid(shop.deliveryZones),
    pickup: { address: shop.address, district: shop.district, city: shop.city, note: shop.pickupNote, slots: pickupSlots(shop.pickupHours, now) },
    paused: pauseOf(shop, now),
  };
}

/** The modes of the approved shop `storeId` at `now`; null when there is no such approved shop. */
export async function deliveryOptions(db: Db, storeId: string, now: Date): Promise<DeliveryOptions | null> {
  const shop = await db.store.findFirst({
    where: { id: storeId, status: 'APPROVED' },
    select: { ...SELECT, pickupHours: { select: { weekday: true, opensAt: true, closesAt: true } } },
  });
  if (!shop) return null;
  return {
    zones: shop.deliveryZones,
    grid: districtGrid(shop.deliveryZones),
    pickup: { address: shop.address, district: shop.district, city: shop.city, note: shop.pickupNote, slots: pickupSlots(shop.pickupHours, now) },
    paused: pauseOf(shop, now),
  };
}

/** The book page's line for each of the approved shops `storeIds` at `now`, in one read. */
export async function offerHandovers(db: Db, storeIds: string[], now: Date): Promise<Map<string, OfferHandover>> {
  if (!storeIds.length) return new Map();
  const shops = await db.store.findMany({ where: { id: { in: [...new Set(storeIds)] }, status: 'APPROVED' }, select: SELECT });
  return new Map(
    shops.map((shop) => [
      shop.id,
      {
        deliveryFromXaf: shop.deliveryZones.length ? Math.min(...shop.deliveryZones.map((z) => z.feeXaf)) : null,
        pickup: true,
        zones: shop.deliveryZones,
        grid: districtGrid(shop.deliveryZones),
        pickupAddress: shop.address,
        pickupNote: shop.pickupNote,
        pausedUntil: pauseOf(shop, now)?.until ?? null,
      },
    ]),
  );
}
