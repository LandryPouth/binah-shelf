import { Inject, Injectable } from '@nestjs/common';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { StockReservationStatus } from '../generated/prisma/enums.js';
import { onceMoreIfCrossed } from '../common/errors/crossed-transaction.js';
import { charLength } from '../common/validation/char-length.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { inApprovedShop } from '../shops/public/index.js';
import { holdExpiry, stockHoldMinutes } from './stock-holds.config.js';
import { STOCK_MAX } from './stock-rules.js';

/*
 * Holds for a checkout (story 05-02, decided by the human on 05/12/2026): an internal API, no HTTP
 * route. Epic 07's checkout calls `reserve`, then `convertToSale` once paid (epic 08) or `release`.
 *
 * Consistency (plan « Decisions »): `Listing.reservedQuantity` always equals the sum of the copy's
 * ACTIVE holds, because every change of either happens in one transaction that first locks the copy
 * (`FOR UPDATE`, several copies in id order, so two carts sharing copies never deadlock). A hold
 * past `expiresAt` still counts until it is touched: `reserve`, `convertToSale` and a seller's
 * correction first expire the copy's own overdue holds, and the sweep (`StockHoldSweep`, every
 * minute) expires the rest, so the seller and readers catch up within a minute. Dev query, empty
 * when the counter is right:
 *
 *   SELECT l."id", l."reservedQuantity", COALESCE(SUM(r."quantity"), 0) AS "active"
 *   FROM "Listing" l LEFT JOIN "StockReservation" r ON r."listingId" = l."id" AND r."status" = 'ACTIVE'
 *   GROUP BY l."id" HAVING l."reservedQuantity" <> COALESCE(SUM(r."quantity"), 0);
 *
 * Lock order, everywhere: the advisory lock of a holder's key (`reserve` only), then the copies
 * (`Listing`, id order), then their holds (`StockReservation`).
 */

/** One line of a cart: a copy and how many of it. */
export type HoldLine = { listingId: string; quantity: number };

/** What `reserve` asks: the caller's opaque reference (a checkout id, no personal data), a key per attempt, the lines. */
export type ReserveRequest = { holderRef: string; idempotencyKey: string; lines: HoldLine[] };

/** A hold as the caller sees it. */
export type Hold = { id: string; listingId: string; quantity: number; status: StockReservationStatus; expiresAt: Date };

/**
 * What `reserve` answers:
 * - `ok: true`: every line is held until `expiresAt`. A repeat of the same holder and key answers
 *   the set first made, and `ok: true` only while every hold of it is still ACTIVE (the repeat first
 *   expires those past their time);
 * - `ok: false, unavailable`: the copies that could not be held; nothing is held on any line, and the
 *   same key may try again;
 * - `ok: false, reason: 'ENDED'`: a repeat of a key whose set is over, at least one hold no longer
 *   ACTIVE (expired, released or sold: see each hold's `status`). Nothing is held anew: the caller
 *   asks again with a new key if it still wants the copies (review round 1, P2-2).
 */
export type ReserveResult =
  | { ok: true; reservations: Hold[]; expiresAt: Date }
  | { ok: false; unavailable: string[] }
  | { ok: false; reason: 'ENDED'; reservations: Hold[] };

/** `release`: the copies are given back (or already were: released or expired); a sold hold cannot be. */
export type ReleaseResult = { ok: true; status: 'RELEASED' | 'EXPIRED' } | { ok: false; reason: 'NOT_FOUND' | 'CONVERTED' };

/** `convertToSale`: the sale (the same answer on a repeat), or why there is none, nothing changed. */
export type SaleResult =
  | { ok: true; reservationId: string; listingId: string; quantity: number; quantityAfter: number; soldAt: Date }
  | { ok: false; reason: 'NOT_FOUND' | 'EXPIRED' | 'RELEASED' };

/** At most this many lines in one call (one shop's cart, rule « one shop per order »). */
export const HOLD_LINES_MAX = 50;
const REF_MAX = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * Overdue copies expired per transaction of the sweep (short transactions: each locks its copies,
 * which a reader's checkout or a seller's correction may wait on); the next round takes the rest.
 */
const SWEEP_BATCH = 100;
const SWEEP_ROUNDS = 100;

/**
 * The first key of the holds' advisory locks (two-key form, as the shelf's `SHELF_LOCK_CLASS`): their
 * own space, never another lock's. The second key is the hash of the holder and its key.
 */
export const HOLD_LOCK_CLASS = 502;

const isRef = (value: unknown): value is string => typeof value === 'string' && charLength(value) >= 1 && charLength(value) <= REF_MAX;

/** The request checked and its lines in id order (the lock order). A caller's mistake throws: there is no user input here. */
export function checkedRequest(request: ReserveRequest): ReserveRequest {
  if (!isRef(request.holderRef) || !isRef(request.idempotencyKey)) throw new RangeError(`holderRef and idempotencyKey are 1–${REF_MAX} characters`);
  const lines = request.lines;
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > HOLD_LINES_MAX) throw new RangeError(`A hold has 1–${HOLD_LINES_MAX} lines`);
  for (const line of lines) {
    if (typeof line.listingId !== 'string' || !UUID.test(line.listingId)) throw new RangeError(`Not a listing id: ${String(line.listingId)}`);
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > STOCK_MAX) throw new RangeError(`A line holds 1–${STOCK_MAX} copies`);
  }
  const sorted = [...lines].map((line) => ({ listingId: line.listingId.toLowerCase(), quantity: line.quantity })).sort((a, b) => (a.listingId < b.listingId ? -1 : 1));
  if (new Set(sorted.map((line) => line.listingId)).size !== sorted.length) throw new RangeError('A copy appears on two lines');
  return { holderRef: request.holderRef, idempotencyKey: request.idempotencyKey, lines: sorted };
}

/** Locks the copies `listingIds` in id order (`FOR UPDATE`); answers the ids found. */
async function lockCopies(tx: Prisma.TransactionClient, listingIds: string[]): Promise<string[]> {
  const rows = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT l."id" FROM "Listing" l WHERE l."id" = ANY(${listingIds}::uuid[]) ORDER BY l."id" FOR UPDATE`);
  return rows.map((row) => row.id);
}

/**
 * Takes up front, in their order, the locks the search's stock summary (story 05-06) will take
 * when this transaction's statements change the copies `listingIds`' stock: their shops FOR SHARE,
 * then their books' keys (`public.binah_lock_book_stock`, migration
 * 20261207130000_book_stock_summary). `reserve` changes stock in two statements (the overdue holds
 * expired, then the new holds), each refreshing its own books: without this, two carts, or a cart
 * and a shop's approval, could take those locks in opposite orders (review P2-2). After `lockCopies`.
 */
async function lockSummary(tx: Prisma.TransactionClient, listingIds: string[]): Promise<void> {
  await tx.$executeRaw(Prisma.sql`SELECT public.binah_lock_book_stock(${listingIds}::uuid[])`);
}

/**
 * Ends the overdue ACTIVE holds of the copies `listingIds` (`EXPIRED`), gives their count back and
 * writes one `RESERVATION_RELEASE` line each. The caller has locked the copies (`lockCopies`). The
 * status update is conditional: a hold another transaction ended is not ended twice.
 */
export async function expireOverdueHolds(tx: Prisma.TransactionClient, listingIds: string[], now: Date): Promise<number> {
  if (listingIds.length === 0) return 0;
  // One statement ends the holds and gives each copy its count back (set-based, review P3-6).
  const ended = await tx.$queryRaw<{ id: string; listingId: string; storeId: string; quantity: number; expiresAt: Date; onHand: number }[]>(Prisma.sql`
    WITH ended AS (
      UPDATE "StockReservation" SET "status" = 'EXPIRED'::"StockReservationStatus", "endedAt" = ${now}
      WHERE "listingId" = ANY(${listingIds}::uuid[]) AND "status" = 'ACTIVE'::"StockReservationStatus" AND "expiresAt" <= ${now}
      RETURNING "id", "listingId", "storeId", "quantity", "expiresAt"
    ), given AS (
      UPDATE "Listing" l SET "reservedQuantity" = l."reservedQuantity" - e."held"
      FROM (SELECT "listingId", sum("quantity")::int AS "held" FROM ended GROUP BY "listingId") e
      WHERE l."id" = e."listingId"
      RETURNING l."id", l."quantity"
    )
    SELECT ended."id", ended."listingId", ended."storeId", ended."quantity", ended."expiresAt", given."quantity" AS "onHand"
    FROM ended JOIN given ON given."id" = ended."listingId"`);
  if (ended.length === 0) return 0;
  // Each release line is dated when the hold truly ended, its `expiresAt` (review P3-2): it sorts
  // before whatever the call that noticed it writes at `now`, in any history ordered by time.
  await tx.stockMovement.createMany({
    data: ended.map((hold) => ({
      listingId: hold.listingId,
      storeId: hold.storeId,
      type: 'RESERVATION_RELEASE' as const,
      delta: 0,
      heldDelta: -hold.quantity,
      quantityAfter: hold.onHand,
      reservationId: hold.id,
      createdAt: hold.expiresAt,
    })),
  });
  return ended.length;
}

const HOLD_COLUMNS = { id: true, listingId: true, quantity: true, status: true, expiresAt: true } as const;

/**
 * `inventory/public`'s holds (story 05-02). Every method takes `now` (the tests move it); the
 * database keeps `expiresAt` in UTC. Built on any database client, so a test can give each caller
 * its own connection.
 */
@Injectable()
export class StockHolds {
  /** `STOCK_HOLD_MINUTES`, read once: a bad value stops the API at start. */
  readonly minutes = stockHoldMinutes();

  constructor(@Inject(PrismaService) private readonly db: PrismaClient) {}

  /**
   * Holds every line, or none: one transaction, the copies locked in id order, each line needing a
   * public copy (published, in an approved shop) with `quantity − reservedQuantity` at least what it
   * asks. The same holder and key answer the set first made, never a second one: `ok` while all
   * its holds are ACTIVE (overdue ones expired first), else `reason: 'ENDED'`. The summary's locks
   * are taken up front (`lockSummary`); run once more if Postgres still broke a deadlock against it.
   */
  reserve(request: ReserveRequest, now: Date = new Date()): Promise<ReserveResult> {
    const checked = checkedRequest(request);
    return onceMoreIfCrossed(() => this.reserveOnce(checked, now));
  }

  /**
   * `reserve` inside the caller's transaction `tx` (story 07-01: an order and its holds are written
   * together, so neither exists without the other). Same answers, same lock order (the key's
   * advisory lock, the copies in id order, their holds); the caller's rollback takes the holds
   * back with the rest. The caller runs its whole transaction once more if Postgres broke a
   * deadlock (`onceMoreIfCrossed`), as `reserve` does.
   */
  reserveIn(tx: Prisma.TransactionClient, request: ReserveRequest, now: Date = new Date()): Promise<ReserveResult> {
    return this.holdIn(tx, checkedRequest(request), now);
  }

  private reserveOnce(checked: ReserveRequest, now: Date): Promise<ReserveResult> {
    return this.db.$transaction((tx) => this.holdIn(tx, checked, now));
  }

  /** The body of `reserve` and `reserveIn`, on a request already checked (`checkedRequest`). */
  private async holdIn(tx: Prisma.TransactionClient, { holderRef, idempotencyKey, lines }: ReserveRequest, now: Date): Promise<ReserveResult> {
    const ids = lines.map((line) => line.listingId);
    // Two calls with one key run one after the other, whatever their lines.
    // (Two keys whose hashes collide only wait for each other: harmless.)
    await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(${HOLD_LOCK_CLASS}::int, hashtext(${holderRef}::text || ':' || ${idempotencyKey}::text))`);
    // A repeat: read under the key's lock, so one waiting behind the first call sees its set.
    const made = await tx.stockReservation.findMany({ where: { holderRef, idempotencyKey }, select: { listingId: true } });
    if (made.length > 0) {
      // The set first made, its copies locked (their own lines, in id order) and its overdue holds
      // expired first: `ok` only while every hold is still ACTIVE (review P2-2).
      const madeIds = [...new Set(made.map((hold) => hold.listingId))].sort();
      await lockCopies(tx, madeIds);
      await lockSummary(tx, madeIds);
      await expireOverdueHolds(tx, madeIds, now);
      const reservations = await tx.stockReservation.findMany({ where: { holderRef, idempotencyKey }, select: HOLD_COLUMNS, orderBy: { listingId: 'asc' } });
      if (reservations.every((hold) => hold.status === 'ACTIVE')) return { ok: true as const, reservations, expiresAt: reservations[0]!.expiresAt };
      return { ok: false as const, reason: 'ENDED' as const, reservations };
    }

    await lockCopies(tx, ids);
    await lockSummary(tx, ids);
    await expireOverdueHolds(tx, ids, now);
    const copies = await tx.$queryRaw<{ id: string; available: number; public: boolean }[]>(Prisma.sql`
      SELECT l."id", l."quantity" - l."reservedQuantity" AS "available",
             (l."status" = 'PUBLISHED'::"ListingStatus" AND ${inApprovedShop(Prisma.sql`l."storeId"`)}) AS "public"
      FROM "Listing" l WHERE l."id" = ANY(${ids}::uuid[])`);
    const byId = new Map(copies.map((copy) => [copy.id, copy]));
    const unavailable = lines
      .filter((line) => {
        const copy = byId.get(line.listingId);
        return !copy || !copy.public || copy.available < line.quantity;
      })
      .map((line) => line.listingId);
    // Nothing held; the overdue holds expired above stay expired (they were over anyway).
    if (unavailable.length > 0) return { ok: false as const, unavailable };

    const expiresAt = holdExpiry(now, this.minutes);
    // Every line in ONE statement (story 05-06): the search's stock summary is refreshed by a
    // statement-level trigger that locks the statement's books in one ordered pass, so two carts
    // taking the last copies of the same books in opposite orders never wait on each other in a
    // cycle (one statement per line did: 40P01, book-stock-summary.e2e-spec.ts). The availability
    // test again, in the update itself: a second guard under the copies' lock.
    const held = await tx.$queryRaw<{ id: string; quantity: number; storeId: string }[]>(Prisma.sql`
      UPDATE "Listing" l SET "reservedQuantity" = l."reservedQuantity" + w."quantity"
      FROM unnest(${ids}::uuid[], ${lines.map((line) => line.quantity)}::int[]) AS w("id", "quantity")
      WHERE l."id" = w."id" AND l."quantity" - l."reservedQuantity" >= w."quantity"
      RETURNING l."id", l."quantity", l."storeId"`);
    const heldCopies = new Map(held.map((copy) => [copy.id, copy]));
    const reservations: Hold[] = [];
    for (const line of lines) {
      const copy = heldCopies.get(line.listingId);
      if (!copy) throw new Error(`Copy ${line.listingId} lost its stock under its lock`);
      const hold = await tx.stockReservation.create({
        data: { listingId: line.listingId, storeId: copy.storeId, quantity: line.quantity, holderRef, idempotencyKey, expiresAt, createdAt: now },
        select: HOLD_COLUMNS,
      });
      await tx.stockMovement.create({
        data: {
          listingId: line.listingId,
          storeId: copy.storeId,
          type: 'RESERVATION',
          delta: 0,
          heldDelta: line.quantity,
          quantityAfter: copy.quantity,
          reservationId: hold.id,
          createdAt: now,
        },
      });
      reservations.push(hold);
    }
    return { ok: true as const, reservations, expiresAt };
  }

  /**
   * Ends an ACTIVE hold (`RELEASED`) and gives its copies back. Idempotent; a sold hold stays sold;
   * a hold past its time is expired first and answers `EXPIRED`.
   */
  release(reservationId: string, now: Date = new Date()): Promise<ReleaseResult> {
    if (typeof reservationId !== 'string' || !UUID.test(reservationId)) return Promise.resolve({ ok: false, reason: 'NOT_FOUND' });
    return this.db.$transaction(async (tx) => {
      const found = await tx.stockReservation.findUnique({ where: { id: reservationId }, select: { listingId: true } });
      if (!found) return { ok: false as const, reason: 'NOT_FOUND' as const };
      await lockCopies(tx, [found.listingId]);
      // Past its time, the hold is EXPIRED, not released (review P3-1): the answer says so.
      await expireOverdueHolds(tx, [found.listingId], now);
      const [ended] = await tx.$queryRaw<{ storeId: string; quantity: number }[]>(Prisma.sql`
        UPDATE "StockReservation" SET "status" = 'RELEASED'::"StockReservationStatus", "endedAt" = ${now}
        WHERE "id" = ${reservationId}::uuid AND "status" = 'ACTIVE'::"StockReservationStatus"
        RETURNING "storeId", "quantity"`);
      if (!ended) {
        const { status } = await tx.stockReservation.findUniqueOrThrow({ where: { id: reservationId }, select: { status: true } });
        return status === 'CONVERTED' ? { ok: false as const, reason: 'CONVERTED' as const } : { ok: true as const, status: status as 'RELEASED' | 'EXPIRED' };
      }
      const [copy] = await tx.$queryRaw<{ quantity: number }[]>(Prisma.sql`
        UPDATE "Listing" SET "reservedQuantity" = "reservedQuantity" - ${ended.quantity}
        WHERE "id" = ${found.listingId}::uuid RETURNING "quantity"`);
      await tx.stockMovement.create({
        data: {
          listingId: found.listingId,
          storeId: ended.storeId,
          type: 'RESERVATION_RELEASE',
          delta: 0,
          heldDelta: -ended.quantity,
          quantityAfter: copy!.quantity,
          reservationId,
          createdAt: now,
        },
      });
      return { ok: true as const, status: 'RELEASED' as const };
    });
  }

  /**
   * Ends every ACTIVE hold of `holderRef` inside the caller's transaction `tx` (story 07-05: an
   * order cancelled or expired, written with its status): a hold past its time is `EXPIRED`, any
   * other `RELEASED`; the copies get their count back with one `RESERVATION_RELEASE` line each. The
   * copies are locked in id order first, as every write of the holds does. Idempotent: holds already
   * ended are left as they are. Answers how many holds it ended.
   */
  async endHolderIn(tx: Prisma.TransactionClient, holderRef: string, now: Date = new Date()): Promise<number> {
    if (!isRef(holderRef)) throw new RangeError(`holderRef is 1–${REF_MAX} characters`);
    const held = await tx.stockReservation.findMany({ where: { holderRef, status: 'ACTIVE' }, select: { listingId: true }, distinct: ['listingId'] });
    if (held.length === 0) return 0;
    const ids = await lockCopies(tx, held.map((hold) => hold.listingId));
    const expired = await expireOverdueHolds(tx, ids, now);
    const released = await tx.$queryRaw<{ id: string; listingId: string; storeId: string; quantity: number; onHand: number }[]>(Prisma.sql`
      WITH ended AS (
        UPDATE "StockReservation" SET "status" = 'RELEASED'::"StockReservationStatus", "endedAt" = ${now}
        WHERE "holderRef" = ${holderRef} AND "listingId" = ANY(${ids}::uuid[]) AND "status" = 'ACTIVE'::"StockReservationStatus"
        RETURNING "id", "listingId", "storeId", "quantity"
      ), given AS (
        UPDATE "Listing" l SET "reservedQuantity" = l."reservedQuantity" - e."held"
        FROM (SELECT "listingId", sum("quantity")::int AS "held" FROM ended GROUP BY "listingId") e
        WHERE l."id" = e."listingId"
        RETURNING l."id", l."quantity"
      )
      SELECT ended."id", ended."listingId", ended."storeId", ended."quantity", given."quantity" AS "onHand"
      FROM ended JOIN given ON given."id" = ended."listingId"`);
    if (released.length > 0)
      await tx.stockMovement.createMany({
        data: released.map((hold) => ({
          listingId: hold.listingId,
          storeId: hold.storeId,
          type: 'RESERVATION_RELEASE' as const,
          delta: 0,
          heldDelta: -hold.quantity,
          quantityAfter: hold.onHand,
          reservationId: hold.id,
          createdAt: now,
        })),
      });
    // `expired` counts every overdue hold of these copies (another holder's too): the sweep's work done early.
    return expired + released.length;
  }

  /**
   * The hold becomes a sale: ACTIVE and not over → `CONVERTED`, on hand and held both lower by its
   * count, one `SALE` line. A repeat answers the same sale. An expired or released hold is not sold
   * and nothing changes (epic 08 owns a late payment, brief §6.3). Only the hold is checked, not the
   * copy's publication: the buyer has paid.
   */
  convertToSale(reservationId: string, now: Date = new Date()): Promise<SaleResult> {
    if (typeof reservationId !== 'string' || !UUID.test(reservationId)) return Promise.resolve({ ok: false, reason: 'NOT_FOUND' });
    return this.db.$transaction((tx) => this.saleIn(tx, reservationId, now));
  }

  /**
   * Every hold of the holder `holderRef` becomes a sale, inside the caller's transaction `tx` (story
   * 07-06: a paid order). The locks are taken up front, in the order `reserve` takes them: all the
   * copies (id order), then their stock summary (`lockSummary`), then the overdue holds expire; only
   * then is each hold converted. Converting hold by hold would interleave copy locks and book keys and
   * could deadlock against a cart's `reserve` (review 07-06 P2). Answers the sales in copy order, or
   * the first reason a hold cannot be sold: the caller rolls back (nothing is undone here). No hold:
   * `NOT_FOUND`.
   */
  async convertHolderToSaleIn(
    tx: Prisma.TransactionClient,
    holderRef: string,
    now: Date = new Date(),
  ): Promise<{ ok: true; sales: Extract<SaleResult, { ok: true }>[] } | { ok: false; reason: 'NOT_FOUND' | 'EXPIRED' | 'RELEASED' }> {
    if (!isRef(holderRef)) return { ok: false, reason: 'NOT_FOUND' };
    const holds = await tx.stockReservation.findMany({ where: { holderRef }, select: { id: true, listingId: true }, orderBy: [{ listingId: 'asc' }, { id: 'asc' }] });
    if (holds.length === 0) return { ok: false, reason: 'NOT_FOUND' };
    const listingIds = [...new Set(holds.map((hold) => hold.listingId))].sort();
    await lockCopies(tx, listingIds);
    await lockSummary(tx, listingIds);
    await expireOverdueHolds(tx, listingIds, now);
    const sales: Extract<SaleResult, { ok: true }>[] = [];
    for (const hold of holds) {
      const sale = await this.sellLocked(tx, hold.id, hold.listingId, now);
      if (!sale.ok) return sale;
      sales.push(sale);
    }
    return { ok: true, sales };
  }

  /** The body of `convertToSale`, on a well-formed id. */
  private async saleIn(tx: Prisma.TransactionClient, reservationId: string, now: Date): Promise<SaleResult> {
    const found = await tx.stockReservation.findUnique({ where: { id: reservationId }, select: { listingId: true } });
    if (!found) return { ok: false as const, reason: 'NOT_FOUND' as const };
    await lockCopies(tx, [found.listingId]);
    await expireOverdueHolds(tx, [found.listingId], now);
    return this.sellLocked(tx, reservationId, found.listingId, now);
  }

  /** Sells the hold `reservationId` of the copy `listingId`: the caller has locked the copy and expired its overdue holds. */
  private async sellLocked(tx: Prisma.TransactionClient, reservationId: string, listingId: string, now: Date): Promise<SaleResult> {
    const found = { listingId };
    const hold = await tx.stockReservation.findUniqueOrThrow({ where: { id: reservationId }, select: { storeId: true, quantity: true, status: true } });
    if (hold.status === 'EXPIRED' || hold.status === 'RELEASED') return { ok: false as const, reason: hold.status };
    if (hold.status === 'CONVERTED') {
      const sale = await tx.stockMovement.findFirstOrThrow({ where: { reservationId, type: 'SALE' }, select: { quantityAfter: true, createdAt: true } });
      return { ok: true as const, reservationId, listingId: found.listingId, quantity: hold.quantity, quantityAfter: sale.quantityAfter, soldAt: sale.createdAt };
    }
    await tx.stockReservation.update({ where: { id: reservationId }, data: { status: 'CONVERTED', endedAt: now } });
    const [copy] = await tx.$queryRaw<{ quantity: number }[]>(Prisma.sql`
      UPDATE "Listing" SET "quantity" = "quantity" - ${hold.quantity}, "reservedQuantity" = "reservedQuantity" - ${hold.quantity}, "updatedAt" = ${now}
      WHERE "id" = ${found.listingId}::uuid RETURNING "quantity"`);
    await tx.stockMovement.create({
      data: {
        listingId: found.listingId,
        storeId: hold.storeId,
        type: 'SALE',
        delta: -hold.quantity,
        heldDelta: -hold.quantity,
        quantityAfter: copy!.quantity,
        reservationId,
        createdAt: now,
      },
    });
    return { ok: true as const, reservationId, listingId: found.listingId, quantity: hold.quantity, quantityAfter: copy!.quantity, soldAt: now };
  }

  /**
   * The sweep: every overdue ACTIVE hold, of any copy, is expired (`STOCK_HOLD_SWEEP_JOB`, every
   * minute), up to `SWEEP_BATCH` copies per transaction. Answers how many holds it ended.
   */
  async expireOverdue(now: Date = new Date()): Promise<number> {
    let ended = 0;
    for (let round = 0; round < SWEEP_ROUNDS; round++) {
      const due = await this.db.$queryRaw<{ listingId: string }[]>(Prisma.sql`
        SELECT DISTINCT r."listingId" FROM "StockReservation" r
        WHERE r."status" = 'ACTIVE'::"StockReservationStatus" AND r."expiresAt" <= ${now}
        LIMIT ${SWEEP_BATCH}`);
      if (due.length === 0) break;
      const ids = due.map((row) => row.listingId);
      ended += await onceMoreIfCrossed(() => this.db.$transaction(async (tx) => expireOverdueHolds(tx, await lockCopies(tx, ids), now)));
      if (due.length < SWEEP_BATCH) break;
    }
    return ended;
  }
}
