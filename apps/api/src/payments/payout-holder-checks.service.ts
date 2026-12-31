import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CRON_LOCK, withCronLock } from '../common/cron-lock.js';
import { ErrorReporter } from '../common/reporting/error-reporter.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { databaseNow } from './database-clock.js';
import { HOLDER_NAMES, type HolderNames } from './provider/holder-names.js';

export const PAYOUT_HOLDER_CHECK_JOB = 'payout-holder-check';
/** A check MMGate did not answer is asked again an hour later. */
export const HOLDER_RETRY_MS = 3600_000;
/** The most numbers one run asks: each call may take 30 s. */
const BATCH = 10;
/** A run stops asking here, so it ends inside its lock (6 min) with a last call of 60 s. */
const RUN_BUDGET_MS = 4 * 60_000;
/** How long « Saisissez le code » waits for the name: the web's proxy cuts at 45 s. */
const INLINE_WAIT_MS = 10_000;

/** No operator can be asked (no v1 contract yet): told once at start, so nobody waits for nothing. */
export class PayoutHolderCheckClosed extends Error {
  constructor() {
    super('Payout holder names cannot be read: no number can be verified');
    this.name = 'PayoutHolderCheckClosed';
  }
}

/**
 * The holder's name of a number whose code was proven (story 08-05): asked at once, then hourly
 * while MMGate does not answer. Unanswered is never « checked »: the number stays where it is.
 */
@Injectable()
export class PayoutHolderChecks implements OnModuleInit {
  private readonly logger = new Logger(PayoutHolderChecks.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(HOLDER_NAMES) private readonly holders: HolderNames,
    private readonly reporter: ErrorReporter,
  ) {}

  onModuleInit(): void {
    if (this.holders.available) return;
    const closed = new PayoutHolderCheckClosed();
    this.logger.warn(closed.message);
    this.reporter.capture(closed, { source: 'payment', errorCode: 'PAYOUT_HOLDER_CHECK_CLOSED' });
  }

  /** The job looks every ten minutes for the numbers due: each is asked once an hour. */
  @Cron(CronExpression.EVERY_10_MINUTES, { name: PAYOUT_HOLDER_CHECK_JOB })
  async run(): Promise<void> {
    await withCronLock(this.prisma, CRON_LOCK.PAYOUT_HOLDER_CHECK, () => this.check(), { timeoutMs: 6 * 60_000, minHoldMs: 30_000 });
  }

  /** The numbers due now, approved shops' only; how many were asked. */
  async check(): Promise<number> {
    const due = await this.prisma.payoutNumber.findMany({
      where: { status: 'HOLDER_PENDING', nextHolderCheckAt: { lte: await databaseNow(this.prisma) }, store: { status: 'APPROVED' } },
      orderBy: { nextHolderCheckAt: 'asc' },
      take: BATCH,
      select: { id: true },
    });
    const started = Date.now();
    let asked = 0;
    for (const { id } of due) {
      // The next run takes the rest.
      if (Date.now() - started >= RUN_BUDGET_MS) break;
      await this.one(id);
      asked += 1;
    }
    return asked;
  }

  /** Asked at once, waited for briefly: a later answer is still written, else the job asks again. */
  async soon(id: string): Promise<void> {
    const asked = this.one(id).catch(() => this.logger.warn('Payout holder check failed: the job asks again'));
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([asked, new Promise<void>((resolve) => (timer = setTimeout(resolve, INLINE_WAIT_MS)))]);
    clearTimeout(timer);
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
