import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import type { City } from '../generated/prisma/enums.js';

/** What another module may know of the caller's own approved shop: its city, for the requests it sees (story 11-01). */
export type OwnApprovedShop = { id: string; slug: string; name: string; city: City };

/** The caller's own shop, whatever its status: `approved` says whether it is approved now. */
export type OwnShop = OwnApprovedShop & { approved: boolean };

/** 403 `SHOP_NOT_APPROVED`: no shop, or one not approved (pending, refused, a change asked). */
export const shopNotApproved = () =>
  new ApiError(HttpStatus.FORBIDDEN, 'SHOP_NOT_APPROVED', 'Votre boutique doit être validée par Binah Shelf pour mettre des livres en vente.');

/**
 * 403 `SHOP_NOT_APPROVED` for a suspended shop (story 10-03, review P3): the same code, which every
 * client already handles, with words that say the shop is suspended, not waiting for its approval.
 */
export const shopSuspended = () =>
  new ApiError(HttpStatus.FORBIDDEN, 'SHOP_NOT_APPROVED', 'Votre boutique est suspendue par Binah Shelf : elle ne peut rien modifier pendant la suspension.');

/** How `ownApprovedShop` holds the row, and the 403 it answers with. */
export type OwnApprovedShopOptions = {
  /**
   * `share` (default): writes of the shop's own rows (copies, photos, stock) may run side by side.
   * `update` (`FOR NO KEY UPDATE`): the writes of one shop's own settings (story 07-03) run one
   * after the other, so two saves at once never deadlock nor mix their rows (review 07-03 P2).
   */
  lock?: 'share' | 'update';
  /** The 403 to answer when the shop is missing or not approved; the default speaks of selling books. */
  refusal?: () => ApiError;
};

/**
 * The approved shop the account `ownerId` owns (one shop per account), or 403
 * `SHOP_NOT_APPROVED` (story 04-02: approved shops only, decided by the human on 02/12/2026).
 * Inside a transaction, the row is locked (`FOR SHARE`, or `FOR NO KEY UPDATE` with
 * `lock: 'update'`): a decision that takes the approval away waits for the write it gates, and
 * the write never lands after it.
 */
export async function ownApprovedShop(
  db: Pick<Prisma.TransactionClient, '$queryRaw'>,
  ownerId: string,
  { lock = 'share', refusal = shopNotApproved }: OwnApprovedShopOptions = {},
): Promise<OwnApprovedShop> {
  const [shop] = await db.$queryRaw<Array<OwnApprovedShop & { status: string }>>(Prisma.sql`
    SELECT s."id", s."slug", s."name", s."city", s."status"::text AS "status"
    FROM "Store" s WHERE s."ownerId" = ${ownerId}::uuid
    ${lock === 'update' ? Prisma.sql`FOR NO KEY UPDATE` : Prisma.sql`FOR SHARE`}`);
  // A suspended shop hears why, unless the caller named its own refusal (story 10-03, review P3).
  if (shop?.status === 'SUSPENDED' && refusal === shopNotApproved) throw shopSuspended();
  if (!shop || shop.status !== 'APPROVED') throw refusal();
  return { id: shop.id, slug: shop.slug, name: shop.name, city: shop.city };
}

/**
 * The shop the account `ownerId` owns, whatever its status, or 403 `SHOP_NOT_APPROVED` without
 * one: for reading its own copies only (« Mes livres », review 04-06 P3-2), so a shop whose
 * approval was taken away (a change asked) still sees what it listed. Every write still goes
 * through `ownApprovedShop`. Not locked: a read gates nothing.
 */
export async function ownShop(db: Pick<Prisma.TransactionClient, '$queryRaw'>, ownerId: string): Promise<OwnShop> {
  const [shop] = await db.$queryRaw<OwnShop[]>(
    Prisma.sql`SELECT s."id", s."slug", s."name", s."city", s."status" = 'APPROVED' AS "approved" FROM "Store" s WHERE s."ownerId" = ${ownerId}::uuid`,
  );
  if (!shop) throw shopNotApproved();
  return shop;
}

/**
 * The shop the account `ownerId` owns, whatever its status but suspended: for the writes a shop
 * whose approval was taken away (a change asked) still makes on its own unpublished work, its
 * studio drafts (story 15-06). A suspended shop writes nothing during its suspension (story
 * 10-03): 403 `SHOP_NOT_APPROVED` with the suspension's words, as `ownApprovedShop` answers; no
 * shop is 403 too. Locked `FOR SHARE` in the same transaction, so a suspension waits for the write
 * it gates and the write never lands after it.
 */
export async function ownUnsuspendedShop(db: Pick<Prisma.TransactionClient, '$queryRaw'>, ownerId: string): Promise<OwnShop> {
  const [shop] = await db.$queryRaw<Array<OwnShop & { status: string }>>(Prisma.sql`
    SELECT s."id", s."slug", s."name", s."city", s."status"::text AS "status", s."status" = 'APPROVED' AS "approved"
    FROM "Store" s WHERE s."ownerId" = ${ownerId}::uuid
    FOR SHARE`);
  if (!shop) throw shopNotApproved();
  if (shop.status === 'SUSPENDED') throw shopSuspended();
  return { id: shop.id, slug: shop.slug, name: shop.name, city: shop.city, approved: shop.approved };
}

/**
 * The approved or suspended shop the account `ownerId` owns, or 403 `SHOP_NOT_APPROVED`: for
 * reading what the shop already holds (its paid orders, story 10-03 review P2), which a suspension
 * leaves readable while it refuses every write (`ownApprovedShop`). A shop never approved
 * (pending, refused) has nothing to read here and keeps the way to its application. Not locked.
 */
export async function ownApprovedOrSuspendedShop(db: Pick<Prisma.TransactionClient, '$queryRaw'>, ownerId: string): Promise<OwnApprovedShop> {
  const [shop] = await db.$queryRaw<Array<OwnApprovedShop & { status: string }>>(
    Prisma.sql`SELECT s."id", s."slug", s."name", s."city", s."status"::text AS "status" FROM "Store" s WHERE s."ownerId" = ${ownerId}::uuid`,
  );
  if (!shop || (shop.status !== 'APPROVED' && shop.status !== 'SUSPENDED')) throw shopNotApproved();
  return { id: shop.id, slug: shop.slug, name: shop.name, city: shop.city };
}
