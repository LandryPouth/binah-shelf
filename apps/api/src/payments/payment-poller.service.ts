import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CRON_LOCK, type CronRun, withCronLock } from '../common/cron-lock.js';
import { ErrorReporter } from '../common/reporting/error-reporter.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OperationBook } from './operation-book.js';
import { maskClosedNumbers } from './payer-number.js';
import { POLLED_OPERATION_STATES } from './payment-state.js';
import { PaymentSettlement } from './payment-settlement.service.js';
import { nextPollAfterFailure } from './poll-schedule.js';
import { PAYMENT_PROVIDER, type PaymentProvider, ProviderUnreachable } from './provider/payment-provider.js';

/** The job's name in the scheduler, so a test can see it (and stop it). */
export const PAYMENT_POLL_JOB = 'payment-poll';
/** Status reads at the same time: a slow provider holds few of the database's connections. */
const WORKERS = 5;
/** Added to the run's budget: a claimed operation is due again then, should the process die before its answer is written. Above the provider's 30 s. */
const CLAIM_LEASE_MS = 45_000;
/** No new read is started past this: the rest is due at the next run. */
const RUN_BUDGET_MS = 60_000;
/** Above the budget and one last 30 s read. */
const LOCK_TIMEOUT_MS = 120_000;
const MIN_HOLD_MS = 2_000;

type Claimed = { id: string; idoper: string; createdAt: Date };

/**
 * The provider's answers, read by us (gap G1: MMGate has no webhook): the only place an order is
 * paid (rule A4). Every open operation whose `nextPollAt` came is read by its IDOPER; `PaymentSettlement`
 * writes what it says. Two instances never read the same one: the cron lock (story 14-04), and each
 * claim takes its row `FOR UPDATE SKIP LOCKED` and moves its `nextPollAt` on before the call, so no
 * transaction stays open while the provider answers and a crash only delays the next read.
 */
@Injectable()
export class PaymentPoller {
  private readonly logger = new Logger(PaymentPoller.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    private readonly book: OperationBook,
    private readonly settlement: PaymentSettlement,
    private readonly reporter: ErrorReporter,
  ) {}

  // Not scheduled in tests: every e2e app would read the shared database's operations every 5 s.
  @Cron('*/5 * * * * *', { name: PAYMENT_POLL_JOB, disabled: process.env.NODE_ENV === 'test' })
  async run(): Promise<CronRun<number> | { status: 'failed' }> {
    try {
      return await withCronLock(this.prisma, CRON_LOCK.PAYMENT_POLL, () => this.poll(), { timeoutMs: LOCK_TIMEOUT_MS, minHoldMs: MIN_HOLD_MS });
    } catch (error) {
      // `withCronLock` reported it; the next run reads what is still due.
      this.logger.error(`Payment poll failed: ${error instanceof Error ? error.name : typeof error}`);
      return { status: 'failed' };
    }
  }

  /** Reads once every operation due when it starts. Answers how many it read. `clock` lets a test choose the time. */
  async poll(clock: () => Date = () => new Date()): Promise<number> {
    const due = clock();
    const startedAt = Date.now();
    await this.book.giveUpStaleSending(due);
    let read = 0;
    const work = async () => {
      while (Date.now() - startedAt < RUN_BUDGET_MS) {
        const operation = await this.claim(due);
        if (!operation) return;
        await this.read(operation, clock);
        read++;
      }
    };
    await Promise.all(Array.from({ length: WORKERS }, work));
    // After the reads: what they closed for a deleted account is masked at once.
    await maskClosedNumbers(this.prisma, clock());
    return read;
  }

  /** The next due operation, its `nextPollAt` moved past the lease; null when none is left. */
  private async claim(due: Date): Promise<Claimed | null> {
    const [row] = await this.prisma.$queryRaw<Claimed[]>`
      UPDATE "ProviderOperation" SET "nextPollAt" = ${new Date(due.getTime() + CLAIM_LEASE_MS + RUN_BUDGET_MS)}
      WHERE "id" = (
        SELECT "id" FROM "ProviderOperation"
        WHERE "nextPollAt" <= ${due} AND "state" IN ('ACCEPTED', 'PENDING') AND "idoper" IS NOT NULL AND "kind" = 'COLLECT'
        ORDER BY "nextPollAt" FOR UPDATE SKIP LOCKED LIMIT 1)
      RETURNING "id", "idoper", "createdAt"`;
    return row ?? null;
  }

  /** One operation read and written. A failure of ours is reported and leaves the others alone: it is due again within seconds. */
  private async read(operation: Claimed, clock: () => Date): Promise<void> {
    try {
      let answer;
      try {
        answer = await this.provider.status(operation.idoper);
      } catch (error) {
        if (!(error instanceof ProviderUnreachable)) throw error;
        answer = 'unreachable' as const;
      }
      await this.settlement.afterStatus(operation.id, answer, clock());
    } catch (error) {
      this.reporter.capture(error, { source: 'payment', errorCode: 'PAYMENT_POLL_FAILED', operationId: operation.id });
      this.logger.error(`Payment operation ${operation.id} could not be read: ${error instanceof Error ? error.name : typeof error}`);
      await this.readSoon(operation, clock());
    }
  }

  /** Brings the next read forward from the claim's lease. Should this fail too, the lease still holds. */
  private async readSoon({ id, createdAt }: Claimed, now: Date): Promise<void> {
    const next = nextPollAfterFailure(createdAt, now);
    if (!next) return;
    try {
      await this.prisma.providerOperation.updateMany({ where: { id, state: { in: [...POLLED_OPERATION_STATES] } }, data: { nextPollAt: next } });
    } catch (error) {
      this.logger.warn(`Payment operation ${id}: read again after its lease only (${error instanceof Error ? error.name : typeof error})`);
    }
  }
}
