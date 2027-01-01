import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AuditService, SYSTEM_ACTOR_ID } from '../audit/public/index.js';
import { CRON_LOCK, type CronRun, withCronLock } from '../common/cron-lock.js';
import { ErrorReporter } from '../common/reporting/error-reporter.js';
import { openOn, outcomeOf } from '../disputes/public/index.js';
import { balanceOf, credit, debit, Ledger } from '../ledger/public/index.js';
import { lockEscrowFacts } from '../orders/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { databaseNow } from './database-clock.js';
import { escrowParts } from './escrow-parts.js';
import { escrowReleaseConfig, type ReleaseVerdict, releaseVerdict } from './escrow-rule.js';
import { LateOrders } from './late-orders.service.js';

/** The job's name in the scheduler. */
export const ESCROW_RELEASE_JOB = 'escrow-release';
/** Open escrows read at a time. */
const PAGE = 100;
/** Two instances fire a run a few seconds apart at most: the late one finds the lock taken. */
const MIN_HOLD_MS = 5_000;

type Open = { orderId: string; operationId: string; heldAt: Date };

/**
 * The release of the money held (story 08-13): 24 h after the handover, a paid order's money becomes
 * available to its shop and our fees become revenue. Every open `OrderEscrow` is gone through, page
 * by page, so that frozen orders never hide the others, each in its own transaction. A release is
 * never undone, and happens once: the cron lock, the conditional close under the order's lock, and
 * the ledger's unique origin (the order).
 */
@Injectable()
export class EscrowRelease {
  private readonly logger = new Logger(EscrowRelease.name);
  /** Read at start: a wrong value stops the API, naming the variable. */
  private readonly config = escrowReleaseConfig();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly ledger: Ledger,
    private readonly reporter: ErrorReporter,
    private readonly lateOrders: LateOrders,
  ) {}

  // Not scheduled in tests, as the payment poll: every e2e app would release the shared database's money.
  @Cron('0 */10 * * * *', { name: ESCROW_RELEASE_JOB, disabled: process.env.NODE_ENV === 'test' })
  async run(): Promise<CronRun<number> | { status: 'failed' }> {
    try {
      return await withCronLock(
        this.prisma,
        CRON_LOCK.ESCROW_RELEASE,
        async () => {
          const released = await this.releaseDue();
          // The 7-day alert goes on even with the releases switched off: it moves no money.
          await this.lateOrders.alert();
          return released;
        },
        { minHoldMs: MIN_HOLD_MS },
      );
    } catch (error) {
      // `withCronLock` reported it; the next run goes through them all again.
      this.logger.error(`Escrow release failed: ${error instanceof Error ? error.name : typeof error}`);
      return { status: 'failed' };
    }
  }

  /**
   * Releases every order whose money is due. Answers how many. One that fails is reported and does
   * not stop the rest; a held amount that is not the expected one is told to the owner once per run.
   */
  async releaseDue(): Promise<number> {
    if (!this.config.enabled) return 0;
    let released = 0;
    const mismatched: Open[] = [];
    let after: Open | undefined;
    for (;;) {
      const page: Open[] = await this.prisma.orderEscrow.findMany({
        where: { closedAt: null, ...(after ? { OR: [{ heldAt: { gt: after.heldAt } }, { heldAt: after.heldAt, orderId: { gt: after.orderId } }] } : {}) },
        orderBy: [{ heldAt: 'asc' }, { orderId: 'asc' }],
        take: PAGE,
        select: { orderId: true, operationId: true, heldAt: true },
      });
      for (const escrow of page) {
        try {
          const verdict = await this.releaseOne(escrow.orderId);
          if (verdict === 'RELEASE') released++;
          else if (verdict === 'MISMATCH') mismatched.push(escrow);
        } catch (error) {
          this.reporter.capture(error, { source: 'payment', errorCode: 'ESCROW_RELEASE_FAILED', operationId: escrow.operationId });
          this.logger.error(`Escrow of order ${escrow.orderId} not released: ${error instanceof Error ? error.name : typeof error}`);
        }
      }
      after = page.at(-1);
      if (page.length < PAGE) break;
    }
    const [first] = mismatched;
    if (first) {
      this.logger.error(`Nothing released: the money held is not the expected one for order(s) ${mismatched.map((escrow) => escrow.orderId).join(', ')}`);
      this.reporter.capture(new Error('ESCROW_MISMATCH'), { source: 'payment', errorCode: 'ESCROW_MISMATCH', operationId: first.operationId });
    }
    if (released > 0) this.logger.log(`Escrows released: ${released}`);
    return released;
  }

  /**
   * One order, in one transaction: its row locked first (`FOR UPDATE`, so a dispute being opened or
   * answered and a handover wait, or are read), then the database's clock, its disputes, its escrow;
   * the escrow closed only if still open, the ledger's entry and the journal's line.
   */
  private releaseOne(orderId: string): Promise<ReleaseVerdict> {
    return this.prisma.$transaction(async (tx) => {
      const order = await lockEscrowFacts(tx, orderId);
      const now = await databaseNow(tx);
      const escrow = await tx.orderEscrow.findUnique({ where: { orderId } });
      if (!order || !escrow) throw new Error(`The escrow of order ${orderId} has no order or no row`);
      // The open disputes first, then the outcomes: see `openOn`.
      const disputeOpen = await openOn(tx, orderId);
      const refundOwed = escrow.refundBookedAt === null && (await outcomeOf(tx, orderId)).some((settled) => settled.outcome !== 'NO_REFUND');
      const parts = escrowParts(order, escrow.refundedBooksXaf);
      const heldXaf = await balanceOf(tx, 'ESCROW_HELD', { orderId });
      const verdict = releaseVerdict({
        status: order.status,
        handedOverAt: order.handedOverAt,
        now,
        hours: this.config.hours,
        closed: escrow.closedAt !== null,
        disputeOpen,
        refundOwed,
        heldXaf,
        expectedXaf: parts.shopXaf + parts.revenueXaf,
      });
      if (verdict !== 'RELEASE') return verdict;

      const { count } = await tx.orderEscrow.updateMany({ where: { orderId, closedAt: null }, data: { closedAt: now, closedAs: 'RELEASED' } });
      if (count !== 1) return 'CLOSED';
      const of = { orderId, storeId: order.storeId };
      await this.ledger.post(tx, {
        origin: { kind: 'ESCROW_RELEASE', id: orderId },
        lines: [
          debit('ESCROW_HELD', heldXaf, of),
          // A part of 0 F has no line (an order at 0 %, or whose books were all refunded).
          ...(parts.shopXaf > 0 ? [credit('SHOP_AVAILABLE', parts.shopXaf, of)] : []),
          ...(parts.revenueXaf > 0 ? [credit('PLATFORM_REVENUE', parts.revenueXaf, { orderId })] : []),
        ],
      });
      await this.audit.record(tx, { actorId: SYSTEM_ACTOR_ID, action: 'ESCROW_RELEASED', subjectType: 'Order', subjectId: orderId, after: { orderRef: order.ref, amountXaf: heldXaf } });
      return verdict;
    });
  }
}
