import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CRON_LOCK, withCronLock } from '../common/cron-lock.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { databaseNow } from './database-clock.js';
import { HOLDER_NAMES, type HolderNames } from './provider/holder-names.js';

export const PAYOUT_HOLDER_CHECK_JOB = 'payout-holder-check';
/** A check MMGate did not answer is asked again an hour later. */
export const HOLDER_RETRY_MS = 3600_000;
/** The most numbers one run asks: each call may take 30 s. */
const BATCH = 10;

/**
 * The holder's name of a number whose code was proven (story 08-05): asked at once, then hourly
 * while MMGate does not answer. Unanswered is never « checked »: the number stays where it is.
 */
@Injectable()
export class PayoutHolderChecks {
  private readonly logger = new Logger(PayoutHolderChecks.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(HOLDER_NAMES) private readonly holders: HolderNames,
  ) {}

  /** The job looks every ten minutes for the numbers due: each is asked once an hour. */
  @Cron(CronExpression.EVERY_10_MINUTES, { name: PAYOUT_HOLDER_CHECK_JOB })
  async run(): Promise<void> {
    await withCronLock(this.prisma, CRON_LOCK.PAYOUT_HOLDER_CHECK, () => this.check(), { timeoutMs: 6 * 60_000, minHoldMs: 30_000 });
  }

  /** The numbers due now, approved shops' only. */
  async check(): Promise<number> {
    const due = await this.prisma.payoutNumber.findMany({
      where: { status: 'HOLDER_PENDING', nextHolderCheckAt: { lte: await databaseNow(this.prisma) }, store: { status: 'APPROVED' } },
      orderBy: { nextHolderCheckAt: 'asc' },
      take: BATCH,
      select: { id: true },
    });
    for (const { id } of due) await this.one(id);
    return due.length;
  }

  /** One number asked; the answer is written only if the number still waits for it. */
  async one(id: string): Promise<void> {
    const row = await this.prisma.payoutNumber.findFirst({ where: { id, status: 'HOLDER_PENDING' }, select: { msisdn: true } });
    if (!row) return;
    const answer = await this.holders.holderName(row.msisdn);
    const now = await databaseNow(this.prisma);
    if (answer.kind !== 'found') {
      // A constant only: never the number, never MMGate's words.
      this.logger.warn('Payout holder name not read: asked again in an hour');
      await this.prisma.payoutNumber.updateMany({ where: { id, status: 'HOLDER_PENDING' }, data: { nextHolderCheckAt: new Date(now.getTime() + HOLDER_RETRY_MS) } });
      return;
    }
    await this.prisma.payoutNumber.updateMany({ where: { id, status: 'HOLDER_PENDING' }, data: { status: 'AWAITING_SHOP', holderName: answer.name, holderCheckedAt: now, nextHolderCheckAt: null } });
  }
}
