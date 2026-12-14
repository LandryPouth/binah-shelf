import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { onceMoreIfCrossed } from '../common/errors/crossed-transaction.js';
import { Prisma, type StoreStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Same bounds as `SHOP_SUSPENSION_RULES` of packages/shared (shop-rules.spec.ts checks they agree). */
export const SUSPENSION_REASON_MIN = 5;
export const SUSPENSION_REASON_MAX = 300;
/** The guichet's page: this many shops, then a cursor. */
export const SHOP_LIST_PAGE = 30;
export const SHOP_LIST_PAGE_MAX = 50;

/** The journal's codes (10-02 shows them under « Modération »). */
export const SHOP_SUSPENDED = 'SHOP_SUSPENDED';
export const SHOP_REINSTATED = 'SHOP_REINSTATED';

const notFound = () => new ApiError(HttpStatus.NOT_FOUND, 'SHOP_NOT_FOUND', 'Cette boutique est introuvable.');
const notSuspendable = () =>
  new ApiError(
    HttpStatus.CONFLICT,
    'SHOP_NOT_SUSPENDABLE',
    'Seule une boutique validée peut être suspendue, et seule une boutique suspendue peut être réactivée.',
  );
const notSuspended = () => new ApiError(HttpStatus.NOT_FOUND, 'NOT_SUSPENDED', 'Cette boutique n’est pas suspendue.');
const invalidCursor = () => new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_CURSOR', 'Cette suite de boutiques n’est plus valable : rechargez la page.');

/** A shop after a suspension or a reinstatement. */
export type ShopStanding = { id: string; status: StoreStatus; suspendedAt: Date | null };

/** One row of the guichet's « Toutes les boutiques ». No phone, no email: the owner's first name and initial. */
export type ListedShop = {
  id: string;
  name: string;
  slug: string;
  city: string;
  district: string;
  owner: string | null;
  status: 'APPROVED' | 'SUSPENDED';
  publishedCount: number;
  suspendedAt: Date | null;
};

export type ShopListQuery = { q?: string; status?: 'approved' | 'suspended'; cursor?: string; limit?: number };

/** What the seller reads of their suspension: since when, and why, as the owner typed it. */
export type Suspension = { since: Date; reason: string };

/** « Aïcha Ndongo » → « Aïcha N. »; one word stays whole; an anonymised or missing owner is null. */
export function ownerShortName(name: string | null | undefined): string | null {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const [first, ...rest] = words;
  // The last word's first grapheme (an accent typed as a combining mark stays with its letter).
  const last = rest[rest.length - 1];
  const letter = last ? new Intl.Segmenter('fr', { granularity: 'grapheme' }).segment(last)[Symbol.iterator]().next().value?.segment : undefined;
  const initial = letter ? ` ${letter.toLocaleUpperCase('fr')}.` : '';
  return `${first}${initial}`;
}

/** The cursor is the last row's name and id, base64url JSON; anything else is not ours. */
function encodeCursor(row: { name: string; id: string }): string {
  return Buffer.from(JSON.stringify([row.name, row.id])).toString('base64url');
}
function decodeCursor(raw: string): { name: string; id: string } | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (!Array.isArray(value) || value.length !== 2) return null;
    const [name, id] = value as unknown[];
    if (typeof name !== 'string' || typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return null;
    return { name, id };
  } catch {
    return null;
  }
}

/**
 * Suspending and reinstating a shop (story 10-03). A suspended shop is `SUSPENDED`: every public
 * read asks for APPROVED (`approvedShop`, `inApprovedShop`) and every seller write for an approved
 * shop of the caller (`ownApprovedShop`), so it leaves the catalogue and its owner's writes are
 * refused with nothing else to filter. Its pause, copies and orders stay as they are.
 *
 * Each change locks the shop's row (`FOR UPDATE`), so two clicks at once write one change and one
 * journal line; doing it again is the same state, without a line. Only APPROVED ↔ SUSPENDED: any
 * other status is 409 `SHOP_NOT_SUSPENDABLE`. The reason lives in the journal only.
 */
@Injectable()
export class ShopSuspensionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  suspend(storeId: string, adminId: string, reason: string, now: Date = new Date()): Promise<ShopStanding> {
    return this.move(storeId, adminId, reason, { from: 'APPROVED', to: 'SUSPENDED', action: 'SHOP_SUSPENDED', suspendedAt: now });
  }

  reinstate(storeId: string, adminId: string, reason: string): Promise<ShopStanding> {
    return this.move(storeId, adminId, reason, { from: 'SUSPENDED', to: 'APPROVED', action: 'SHOP_REINSTATED', suspendedAt: null });
  }

  private move(
    storeId: string,
    adminId: string,
    reason: string,
    step: { from: StoreStatus; to: StoreStatus; action: string; suspendedAt: Date | null },
  ): Promise<ShopStanding> {
    // A status change rewrites the shop's book summaries (triggers of 05-03): a deadlock with an
    // order or a stock change is retried once (`onceMoreIfCrossed`).
    return onceMoreIfCrossed(() =>
      this.prisma.$transaction(async (tx) => {
        const [shop] = await tx.$queryRaw<{ status: StoreStatus; suspendedAt: Date | null }[]>(
          Prisma.sql`SELECT "status", "suspendedAt" FROM "Store" WHERE "id" = ${storeId}::uuid FOR UPDATE`,
        );
        if (!shop) throw notFound();
        if (shop.status === step.to) return { id: storeId, status: shop.status, suspendedAt: shop.suspendedAt };
        if (shop.status !== step.from) throw notSuspendable();
        const updated = await tx.store.update({
          where: { id: storeId },
          data: { status: step.to, suspendedAt: step.suspendedAt },
          select: { id: true, status: true, suspendedAt: true },
        });
        await this.audit.record(tx, {
          actorId: adminId,
          action: step.action,
          subjectType: 'Store',
          subjectId: storeId,
          reason,
          before: { status: step.from },
          after: { status: step.to },
        });
        return updated;
      }),
    );
  }

  /**
   * The guichet's approved and suspended shops, by name (then id), `limit` a page; `q` matches the
   * name or the district, without case or accents. Pending, refused and draft shops are the queue's.
   */
  async list(query: ShopListQuery): Promise<{ items: ListedShop[]; nextCursor: string | null }> {
    const after = query.cursor === undefined ? null : decodeCursor(query.cursor);
    if (query.cursor !== undefined && !after) throw invalidCursor();
    const limit = Math.min(query.limit ?? SHOP_LIST_PAGE, SHOP_LIST_PAGE_MAX);
    const statuses: StoreStatus[] = query.status === 'approved' ? ['APPROVED'] : query.status === 'suspended' ? ['SUSPENDED'] : ['APPROVED', 'SUSPENDED'];
    const q = query.q?.trim();
    const like = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
    const rows = await this.prisma.$queryRaw<
      Array<{ id: string; name: string; slug: string; city: string; district: string; ownerName: string | null; status: 'APPROVED' | 'SUSPENDED'; publishedCount: number; suspendedAt: Date | null }>
    >(Prisma.sql`
      SELECT s."id", s."name", s."slug", s."city"::text AS "city", s."district", u."name" AS "ownerName",
             s."status"::text AS "status", s."suspendedAt",
             (SELECT count(*)::int FROM "Listing" l WHERE l."storeId" = s."id" AND l."status" = 'PUBLISHED') AS "publishedCount"
      FROM "Store" s
      LEFT JOIN "User" u ON u."id" = s."ownerId" AND u."deletedAt" IS NULL
      WHERE s."status"::text IN (${Prisma.join(statuses)})
        ${like ? Prisma.sql`AND (unaccent(lower(s."name")) LIKE unaccent(lower(${like})) OR unaccent(lower(s."district")) LIKE unaccent(lower(${like})))` : Prisma.empty}
        ${after ? Prisma.sql`AND (s."name", s."id") > (${after.name}, ${after.id}::uuid)` : Prisma.empty}
      ORDER BY s."name", s."id"
      LIMIT ${limit + 1}`);
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      items: page.map(({ ownerName, ...row }) => ({ ...row, owner: ownerShortName(ownerName) })),
      nextCursor: rows.length > limit && last ? encodeCursor(last) : null,
    };
  }

  /** Since when `storeId` is suspended and why (its last `SHOP_SUSPENDED` line); null when it is not. */
  async lastSuspension(storeId: string): Promise<Suspension | null> {
    const shop = await this.prisma.store.findUnique({ where: { id: storeId }, select: { status: true, suspendedAt: true } });
    if (shop?.status !== 'SUSPENDED' || !shop.suspendedAt) return null;
    const lines = await this.audit.history('Store', [storeId], [SHOP_SUSPENDED]);
    return { since: shop.suspendedAt, reason: lines[lines.length - 1]?.reason ?? '' };
  }

  /** The caller's own suspension (« Ma boutique »): 404 `NOT_SUSPENDED` when their shop is not suspended, or without one. */
  async mine(ownerId: string): Promise<Suspension> {
    const shop = await this.prisma.store.findFirst({ where: { ownerId }, select: { id: true } });
    const suspension = shop ? await this.lastSuspension(shop.id) : null;
    if (!suspension) throw notSuspended();
    return suspension;
  }
}
