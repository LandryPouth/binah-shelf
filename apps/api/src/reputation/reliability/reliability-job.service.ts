import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AuditService } from '../../audit/public/index.js';
import { CRON_LOCK, type CronRun, reportCronError, withCronLock } from '../../common/cron-lock.js';
import { decisionsAgainst, type LostDispute } from '../../disputes/public/index.js';
import { LISTING_RESTORED, reportedCopies } from '../../listings/public/index.js';
import { type MisleadingRemoval, misleadingRemovals } from '../../moderation/public/index.js';
import { type HandedOverOrder, handedOverSince, type MissedDeadline, missedDeadlines, reliabilityOrder } from '../../orders/public/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { SHOP_REINSTATED, SHOP_SUSPENDED } from '../../shops/public/index.js';
import { judgedAt, suspendedDuring } from './deadline-rule.js';
import { ReliabilityFacts, type Waiting } from './reliability-facts.service.js';
import { RELIABILITY_CONFIG, type ReliabilityConfig, yearBefore } from './reliability-rules.js';

/** The job's name in the scheduler. */
export const RELIABILITY_JOB = 'reliability-facts';
const PAGE = 200;
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** A dispute may be opened for 24 h after the handover; 10 minutes more for one at the last second (as 08-13). */
const SETTLE_AFTER_MS = DAY + 10 * MINUTE;
/** The same margin for a deadline: an acceptance at the last second is read. */
const JUDGE_MARGIN_MS = 10 * MINUTE;
/**
 * A deadline is looked for in the orders paid this long ago at most: 48 h is the longest, the rest
 * covers a job that was down. Beyond, the miss is forgotten, in the shop's favour.
 */
const DEADLINES_FROM_MS = 9 * DAY;
/** Handovers commit out of order: read again from a little before the latest one noted. */
const NOTE_OVERLAP_MS = HOUR;
/** Two instances fire a run a few seconds apart at most: the late one finds the lock taken. */
const MIN_HOLD_MS = 5_000;

/** Every page of `read`, whose cursor is the last row of the page before. */
async function pages<T>(read: (after: T | undefined) => Promise<T[]>, each: (page: T[]) => Promise<void>): Promise<void> {
  let after: T | undefined;
  for (;;) {
    const page = await read(after);
    if (page.length > 0) await each(page);
    if (page.length < PAGE) return;
    after = page.at(-1);
  }
}

/**
 * Turns what happened into reliability facts (story 18-01), every hour, in five steps: note the
 * handed-over orders, settle those whose 24 h are over, and write the faults of the disputes lost,
 * the deadlines missed and the listings removed as misleading. Each step, and each order, stands
 * alone: one failing is reported and the next ones run; the next hour takes it up again.
 */
@Injectable()
export class ReliabilityJob {
  private readonly logger = new Logger(ReliabilityJob.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly facts: ReliabilityFacts,
    private readonly audit: AuditService,
    @Inject(RELIABILITY_CONFIG) private readonly config: ReliabilityConfig,
  ) {}

  // Not scheduled in tests: every e2e app would judge the shared database's orders.
  @Cron('0 25 * * * *', { name: RELIABILITY_JOB, disabled: process.env.NODE_ENV === 'test' })
  async run(now = new Date(), { minHoldMs = MIN_HOLD_MS } = {}): Promise<CronRun<void> | { status: 'failed' }> {
    try {
      return await withCronLock(this.prisma, CRON_LOCK.RELIABILITY_FACTS, () => this.pass(now), { minHoldMs });
    } catch (error) {
      // `withCronLock` reported it; the next run goes through them all again.
      this.logger.error(`Reliability facts failed: ${error instanceof Error ? error.name : typeof error}`);
      return { status: 'failed' };
    }
  }

  /** The five steps in order, without the cron lock (`run` takes it). */
  async pass(now: Date): Promise<void> {
    await this.attempt('note', () => this.note());
    await this.attempt('settle', () => this.settle(now));
    await this.attempt('disputes', () => this.disputesLost(now));
    await this.attempt('deadlines', () => this.deadlines(now));
    await this.attempt('listings', () => this.listings(now));
  }

  /** What may still count: after the start, and 12 months back. */
  private countedFrom(now: Date): Date {
    return new Date(Math.max(this.config.since.getTime(), yearBefore(now).getTime()));
  }

  private async note(): Promise<void> {
    const latest = await this.prisma.reliabilityFact.findFirst({ orderBy: { at: 'desc' }, select: { at: true } });
    const from = new Date(Math.max(this.config.since.getTime(), latest ? latest.at.getTime() - NOTE_OVERLAP_MS : 0));
    await pages<HandedOverOrder>(
      (after) => handedOverSince(this.prisma, from, after, PAGE),
      async (page) => {
        await this.facts.note(page);
      },
    );
  }

  private async settle(now: Date): Promise<void> {
    const due = new Date(now.getTime() - SETTLE_AFTER_MS);
    // By cursor, not by « still waiting »: an order with an open dispute never blocks the page.
    await pages<Waiting>(
      (after) =>
        this.prisma.reliabilityFact.findMany({
          where: { settledAt: null, at: { lte: due }, ...(after ? { OR: [{ at: { gt: after.at } }, { at: after.at, orderId: { gt: after.orderId } }] } : {}) },
          orderBy: [{ at: 'asc' }, { orderId: 'asc' }],
          take: PAGE,
          select: { orderId: true, readerId: true, storeId: true, at: true },
        }),
      async (page) => {
        for (const waiting of page) await this.attempt('settle one order', () => this.facts.settle(waiting, now));
      },
    );
  }

  private async disputesLost(now: Date): Promise<void> {
    await pages<LostDispute>(
      (after) => decisionsAgainst(this.prisma, this.countedFrom(now), after, PAGE),
      async (page) => {
        for (const dispute of page)
          await this.attempt('one dispute', async () => {
            const order = await reliabilityOrder(this.prisma, dispute.orderId);
            if (!order) return;
            await this.facts.fault({
              party: dispute.decidedAgainst === 'SHOP' ? { storeId: order.storeId } : { userId: order.buyerId },
              kind: dispute.badFaith ? 'DISPUTE_BAD_FAITH' : 'DISPUTE_LOST',
              originKind: 'DISPUTE',
              originId: dispute.id,
              orderRef: order.ref,
              at: dispute.decidedAt,
            });
          });
      },
    );
  }

  private async deadlines(now: Date): Promise<void> {
    const from = new Date(now.getTime() - DEADLINES_FROM_MS);
    await pages<MissedDeadline>(
      (after) => missedDeadlines(this.prisma, from, now, after, PAGE),
      async (page) => {
        // A deadline of the night is judged at 10:00, and an acceptance before then is in time.
        const missed = page.flatMap((order) => {
          const judged = judgedAt(order.acceptBy);
          const over = judged.getTime() + JUDGE_MARGIN_MS <= now.getTime();
          const late = order.acceptedAt === null || order.acceptedAt > judged;
          return over && late && order.acceptBy >= this.config.since ? [{ ...order, judged }] : [];
        });
        if (missed.length === 0) return;
        const lines = await this.audit.history('Store', [...new Set(missed.map((order) => order.storeId))], [SHOP_SUSPENDED, SHOP_REINSTATED]);
        for (const order of missed) {
          const own = lines.filter((line) => line.subjectId === order.storeId);
          // A suspended shop could not accept.
          if (suspendedDuring(own, order.paidAt, order.judged)) continue;
          await this.attempt('one deadline', () =>
            this.facts.fault({
              party: { storeId: order.storeId },
              kind: 'ACCEPT_DEADLINE_MISSED',
              originKind: 'ORDER_DEADLINE',
              originId: order.id,
              orderRef: order.ref,
              at: order.acceptBy,
            }),
          );
        }
      },
    );
  }

  private async listings(now: Date): Promise<void> {
    await pages<MisleadingRemoval>(
      (after) => misleadingRemovals(this.prisma, this.countedFrom(now), after, PAGE),
      async (page) => {
        const ids = [...new Set(page.map((removal) => removal.listingId))];
        const copies = await reportedCopies(this.prisma, ids);
        const restored = await this.audit.history('Listing', ids, [LISTING_RESTORED]);
        for (const removal of page) {
          await this.attempt('one removal', async () => {
            const copy = copies.get(removal.listingId);
            if (copy)
              await this.facts.fault({
                party: { storeId: copy.storeId },
                kind: 'LISTING_MISLEADING',
                originKind: 'LISTING_REMOVAL',
                originId: removal.originId,
                title: copy.title,
                at: removal.closedAt,
              });
            // Read in the journal, not from today's status: a copy restored then removed again between
            // two runs still has its first fault voided.
            if (restored.some((line) => line.subjectId === removal.listingId && line.createdAt > removal.closedAt))
              await this.facts.void('LISTING_REMOVAL', removal.originId, LISTING_RESTORED, now);
          });
        }
      },
    );
  }

  private async attempt(what: string, work: () => Promise<unknown>): Promise<void> {
    try {
      await work();
    } catch (error) {
      reportCronError(error, CRON_LOCK.RELIABILITY_FACTS);
      this.logger.error(`Reliability facts, ${what} failed: ${error instanceof Error ? error.name : typeof error}`);
    }
  }
}
