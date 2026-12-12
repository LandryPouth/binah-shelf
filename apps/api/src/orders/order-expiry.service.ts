import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CRON_LOCK, type CronRun, withCronLock } from '../common/cron-lock.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { OrderStatus } from '../generated/prisma/enums.js';
import { StockHolds } from '../inventory/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { transition } from './order-transitions.js';

/** The job's name in the scheduler, so a test can see it is registered. */
export const ORDER_EXPIRY_SWEEP_JOB = 'order-expiry-sweep';
/** The least time one sweep keeps the lock (story 14-04): well below the minute between sweeps. */
export const ORDER_EXPIRY_SWEEP_MIN_HOLD_MS = 5_000;
/** Overdue orders expired per round of the sweep, each in its own short transaction. */
const SWEEP_BATCH = 100;
const SWEEP_ROUNDS = 20;

/** An order as its expiry reads it. */
type Expirable = { id: string; status: OrderStatus; holdExpiresAt: Date };

/**
 * An unpaid order past its 15 minutes (story 07-05): `PENDING_PAYMENT` → `PAYMENT_EXPIRED`, with
 * its history row and its holds ended, in one transaction. Done on every read of the reader's
 * orders (so a reader never sees a stale order) and by the sweep every minute; both go through the
 * conditional `transition`, so an order is expired once, one history row, whoever is first.
 */
@Injectable()
export class OrderExpiry {
  private readonly logger = new Logger(OrderExpiry.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly holds: StockHolds,
  ) {}

  /**
   * Expires `order` in `tx` when it is unpaid and past its time: the order's row first (the
   * conditional update locks it), then its holds through `inventory`. `true` once this call
   * expired it; `false` when it is not due or another transaction moved it first.
   */
  async expireIn(tx: Prisma.TransactionClient, order: Expirable, now: Date): Promise<boolean> {
    if (order.status !== 'PENDING_PAYMENT' || order.holdExpiresAt > now) return false;
    if (!(await transition(tx, order, 'PAYMENT_EXPIRED', null, now))) return false;
    await this.holds.endHolderIn(tx, order.id, now);
    return true;
  }

  /**
   * Every overdue unpaid order of `buyerId` (the list's read), each in its own transaction as the
   * sweep does: one transaction holding several orders' rows and copies could cross the sweep
   * holding one of them (a copy shared by two orders) and deadlock.
   */
  async expireBuyer(buyerId: string, now: Date): Promise<void> {
    const due = await this.prisma.order.findMany({ where: { buyerId, status: 'PENDING_PAYMENT', holdExpiresAt: { lte: now } }, select: { id: true, status: true, holdExpiresAt: true } });
    for (const order of due) await this.prisma.$transaction((tx) => this.expireIn(tx, order, now));
  }

  /**
   * The sweep's work: every overdue unpaid order, each in its own transaction. Answers how many it
   * expired. One order that fails is logged and skipped (it stays due: its next read or the next
   * minute tries again), never stopping the others: oldest first, it would otherwise be picked
   * first and fail again every minute.
   */
  async expireOverdue(now: Date = new Date()): Promise<number> {
    let expired = 0;
    const failed: string[] = [];
    for (let round = 0; round < SWEEP_ROUNDS; round++) {
      const due = await this.prisma.order.findMany({
        where: { status: 'PENDING_PAYMENT', holdExpiresAt: { lte: now }, ...(failed.length > 0 ? { id: { notIn: failed } } : {}) },
        select: { id: true, status: true, holdExpiresAt: true },
        orderBy: { holdExpiresAt: 'asc' },
        take: SWEEP_BATCH,
      });
      for (const order of due) {
        try {
          if (await this.prisma.$transaction((tx) => this.expireIn(tx, order, now))) expired++;
        } catch (error) {
          failed.push(order.id);
          this.logger.error(`Order ${order.id} could not expire: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      if (due.length < SWEEP_BATCH) break;
    }
    return expired;
  }
}

/**
 * Every minute (story 07-05), next to epic 05's hold sweep: the unpaid orders nobody read are
 * expired, so a shop's « Réservé » and the readers' availability catch up within a minute.
 * Correctness never waits on it: every read of an order expires it first. One instance sweeps at a
 * time (story 14-04): the others skip that minute.
 */
@Injectable()
export class OrderExpirySweep {
  private readonly logger = new Logger(OrderExpirySweep.name);

  constructor(
    private readonly expiry: OrderExpiry,
    private readonly prisma: PrismaService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, { name: ORDER_EXPIRY_SWEEP_JOB })
  async run(): Promise<CronRun<void> | { status: 'failed' }> {
    try {
      return await withCronLock(
        this.prisma,
        CRON_LOCK.ORDER_EXPIRY_SWEEP,
        async () => {
          const expired = await this.expiry.expireOverdue();
          if (expired > 0) this.logger.log(`Orders expired: ${expired}`);
        },
        { timeoutMs: 50_000, minHoldMs: ORDER_EXPIRY_SWEEP_MIN_HOLD_MS },
      );
    } catch (error) {
      // The next minute tries again; until then every read of an order still expires it.
      this.logger.error(`Order expiry sweep failed: ${error instanceof Error ? error.message : String(error)}`);
      return { status: 'failed' };
    }
  }
}
