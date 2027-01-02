import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import type { ReliabilityFaultKind, ReliabilityOrigin } from '../../generated/prisma/enums.js';
import { disputeVerdicts } from '../../disputes/public/index.js';
import { lockActiveAccount } from '../../identity/public/index.js';
import { type HandedOverOrder, reliabilityOrder } from '../../orders/public/index.js';
import { VerifiedPhones } from '../../phone-verification/public/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { shopWhatsApp } from '../../shops/public/index.js';
import { handoverCounts } from './handover-rule.js';
import { countsUntil, FAULT_HALF_POINTS, RELIABILITY_CONFIG, type ReliabilityConfig } from './reliability-rules.js';

/** The advisory lock of every write here, its class free of the others' (502, 606, 701, 801, 811). */
const LOCK_CLASS = 821;
const LOCK_KEY = 1;
/** Two orders of one reader at one shop closer than this count once. */
const PAIR_MS = 30 * 24 * 60 * 60 * 1000;

/** A handed-over order waiting for the 24 h or for a dispute. */
export type Waiting = { orderId: string; readerId: string; storeId: string; at: Date };

export type NewFault = {
  party: { userId: string } | { storeId: string };
  kind: ReliabilityFaultKind;
  originKind: ReliabilityOrigin;
  originId: string;
  at: Date;
  orderRef?: string;
  title?: string;
};

/**
 * The only writer of `ReliabilityFact` and `ReliabilityFault` (`reliability-writes.spec.ts`). Every
 * write transaction first takes the advisory lock, so a run past its cron timeout cannot overlap the
 * next one; the unique keys are the last word.
 */
@Injectable()
export class ReliabilityFacts {
  constructor(
    private readonly prisma: PrismaService,
    private readonly phones: VerifiedPhones,
    @Inject(RELIABILITY_CONFIG) private readonly config: ReliabilityConfig,
  ) {}

  /** Handed-over orders, unsettled; one already noted is left as it is. */
  note(orders: readonly HandedOverOrder[]): Promise<unknown> {
    return this.write((tx) =>
      tx.reliabilityFact.createMany({
        data: orders.map((order) => ({ orderId: order.id, readerId: order.buyerId, storeId: order.storeId, at: order.handedOverAt })),
        skipDuplicates: true,
      }),
    );
  }

  /**
   * Judges one waiting order, in one transaction: its row locked, every dispute of the order read at
   * once (one still open: left for the next run), whom it counts for, and the pair's 30 days. A pair is
   * judged oldest first: an order waits while an earlier one of the pair, less than 30 days before it,
   * is not judged, so a dispute decided late changes nothing of which orders count.
   */
  async settle({ orderId, readerId, storeId }: Waiting, now: Date): Promise<void> {
    // The shop's number against the ones the reader verified: compared, never kept. A reader's
    // verifications are gone with their account.
    const digits = await shopWhatsApp(this.prisma, storeId);
    const sharesVerified = digits !== null && (await this.phones.of([{ userId: readerId, phone: `+${digits}` }])).size > 0;
    await this.write(async (tx) => {
      const [row] = await tx.$queryRaw<{ at: Date }[]>`
        SELECT "at" FROM "ReliabilityFact" WHERE "orderId" = ${orderId}::uuid AND "settledAt" IS NULL FOR UPDATE`;
      if (!row) return;
      const earlierWaiting = await tx.reliabilityFact.count({
        where: {
          readerId,
          storeId,
          settledAt: null,
          at: { gt: new Date(row.at.getTime() - PAIR_MS), lte: row.at, gte: this.config.since },
          // Two handovers at the same instant: the smaller id first, as the job reads them.
          OR: [{ at: { lt: row.at } }, { orderId: { lt: orderId } }],
        },
      });
      if (earlierWaiting > 0) return;
      const { open, verdicts } = await disputeVerdicts(tx, orderId);
      if (open) return;
      const order = await reliabilityOrder(tx, orderId);
      if (!order) return;
      // After as much as before: never two of a pair within 30 days, in whatever order they were judged.
      const pairTaken =
        (await tx.reliabilityFact.count({
          where: {
            readerId,
            storeId,
            orderId: { not: orderId },
            settledAt: { not: null },
            OR: [{ forReader: true }, { forShop: true }],
            at: { gt: new Date(row.at.getTime() - PAIR_MS), lt: new Date(row.at.getTime() + PAIR_MS), gte: this.config.since },
          },
        })) > 0;
      const counts = handoverCounts({ booksXaf: order.booksXaf, items: order.items, verdicts, selfDealt: order.selfDealt || sharesVerified, pairTaken });
      await tx.reliabilityFact.updateMany({ where: { orderId, settledAt: null }, data: { settledAt: now, ...counts } });
    });
  }

  /**
   * One fault, once per origin. A reader's only while their account is live, locked against a deletion
   * until written: the deletion's hook then removes it.
   */
  fault({ party, kind, at, ...fault }: NewFault): Promise<void> {
    return this.write(async (tx) => {
      if ('userId' in party && !(await lockActiveAccount(tx, party.userId))) return;
      await tx.reliabilityFault.createMany({
        data: [{ ...fault, ...party, party: 'userId' in party ? 'READER' : 'SHOP', kind, halfPoints: FAULT_HALF_POINTS[kind], at, expiresAt: countsUntil(at) }],
        skipDuplicates: true,
      });
    });
  }

  /** The fault of `originId` no longer counts: its origin was reversed. */
  void(originKind: ReliabilityOrigin, originId: string, voidReason: string, now: Date): Promise<unknown> {
    return this.write((tx) => tx.reliabilityFault.updateMany({ where: { originKind, originId, voidedAt: null }, data: { voidedAt: now, voidReason } }));
  }

  /** The account deletion's hook: the faults against it are erased; its orders still count for the shops. */
  async forgetReader(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.reliabilityFault.deleteMany({ where: { userId } });
  }

  private write<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK_CLASS}::int, ${LOCK_KEY}::int)`;
      return work(tx);
    });
  }
}
