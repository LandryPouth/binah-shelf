import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CRON_LOCK, type CronRun, withCronLock } from '../../common/cron-lock.js';
import { ErrorReporter } from '../../common/reporting/error-reporter.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PAYMENT_PROVIDER, type PaymentProvider, ProviderUnreachable } from '../provider/payment-provider.js';
import { type Clock, DATABASE_CLOCK, DisbursementBook, type Taken } from './disbursement-book.js';
import type { DisburseAnswer } from './disbursement-rule.js';
import { MONEY_OUT_CONFIG, type MoneyOutConfig } from './money-out.config.js';

/** The job's name in the scheduler, so a test can see it (and stop it). */
export const DISBURSEMENT_JOB = 'disbursements';
/** No new status read, then no new send, past these: the rest is due at the next run. */
const READ_BUDGET_MS = 30_000;
const SEND_BUDGET_MS = 60_000;
/** A call later than this after its operation's commit is not made. */
const CALL_WITHIN_MS = 10_000;
const LOCK_TIMEOUT_MS = 120_000;
const MIN_HOLD_MS = 5_000;

/**
 * The one door through which money leaves (story 08-14): every 15 s, one call at a time. The only
 * file that calls `disburse` (`payments-writes.spec.ts`): once per operation, committed `SENDING`
 * before, never again when nobody knows what became of it (MMGate has no idempotency key).
 */
@Injectable()
export class DisbursementJob implements OnModuleDestroy {
  private readonly logger = new Logger(DisbursementJob.name);
  private readonly running = new Set<Promise<void>>();
  private stopping = false;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @Inject(MONEY_OUT_CONFIG) private readonly money: MoneyOutConfig,
    private readonly book: DisbursementBook,
    private readonly reporter: ErrorReporter,
  ) {}

  // Not scheduled in tests: every e2e app would send the shared database's rows.
  @Cron('*/15 * * * * *', { name: DISBURSEMENT_JOB, disabled: process.env.NODE_ENV === 'test' })
  async run(): Promise<CronRun<void> | { status: 'failed' }> {
    try {
      return await withCronLock(this.prisma, CRON_LOCK.DISBURSEMENTS, () => this.tick(), { timeoutMs: LOCK_TIMEOUT_MS, minHoldMs: MIN_HOLD_MS });
    } catch (error) {
      // `withCronLock` reported it; the next run takes what is still due.
      this.logger.error(`Disbursement job failed: ${error instanceof Error ? error.name : typeof error}`);
      return { status: 'failed' };
    }
  }

  /** A stop of the API takes no new send and waits for the call under way and its answer. */
  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    await Promise.allSettled(this.running);
  }

  /** One run. `clock` lets a test add an offset to the database's time. */
  async tick(clock: Clock = DATABASE_CLOCK): Promise<void> {
    const run = this.runOnce(clock);
    this.running.add(run);
    try {
      await run;
    } finally {
      this.running.delete(run);
    }
  }

  private async runOnce(clock: Clock): Promise<void> {
    const startedAt = performance.now();
    /** The held and unknown ones reported in this run. */
    const told = new Set<string>();
    await this.step('stale calls', () => this.book.giveUpStaleSending(clock));
    await this.step('status reads', () => this.readStatuses(clock, startedAt, told));
    await this.step('ends left undone', async () => {
      for (const id of await this.book.endsLeftUndone(clock)) if (await this.book.end(id, clock)) told.add(id);
    });
    if (this.money.enabled) await this.step('sends', () => this.send(clock, startedAt, told));
    await this.step('masking', () => this.book.maskNumbers(clock));
    await this.step('reminders', () => this.book.remind(clock, told));
  }

  /** A step that fails is reported, naming the step and its row when it has one, and leaves the others to run. */
  private async step(name: string, run: () => Promise<unknown>, row?: { operationId: string; disbursementId: string }): Promise<void> {
    try {
      await run();
    } catch (error) {
      this.reporter.capture(error, { source: 'payment', errorCode: 'DISBURSEMENT_JOB_FAILED', step: name, ...row });
      this.logger.error(`Disbursement job, ${name}${row ? ` of operation ${row.operationId}` : ''}: ${error instanceof Error ? error.name : typeof error}`);
    }
  }

  private async readStatuses(clock: Clock, startedAt: number, told: Set<string>): Promise<void> {
    const due = await this.book.timeOf(clock);
    while (performance.now() - startedAt < READ_BUDGET_MS) {
      const operation = await this.book.claimRead(due);
      if (!operation) return;
      await this.step('status read', async () => {
        let answer;
        try {
          answer = await this.provider.status(operation.idoper);
        } catch (error) {
          if (!(error instanceof ProviderUnreachable)) throw error;
          answer = 'unreachable' as const;
        }
        await this.book.writeStatus(operation.id, operation.disbursementId, answer, clock);
        if (await this.book.end(operation.disbursementId, clock)) told.add(operation.disbursementId);
      }, { operationId: operation.id, disbursementId: operation.disbursementId });
    }
  }

  private async send(clock: Clock, startedAt: number, told: Set<string>): Promise<void> {
    if (!(await this.book.anythingDue(clock)) || !(await this.providerAnswers(clock))) return;
    while (!this.stopping && performance.now() - startedAt < SEND_BUDGET_MS) {
      const turn = await this.book.takeNext(clock, this.money.dailyMaxXaf);
      if (turn.kind === 'done') return;
      if (turn.kind === 'held') told.add(turn.id);
      if (turn.kind === 'send') await this.call(turn.taken, clock, told);
    }
  }

  /** Before the first call of a run: MMGate down, nothing is sent and nothing becomes unknown. A bad token stops everything. */
  private async providerAnswers(clock: Clock): Promise<boolean> {
    let answer;
    try {
      answer = await this.provider.balance();
    } catch (error) {
      if (!(error instanceof ProviderUnreachable)) throw error;
      this.logger.warn('No payout sent: the provider cannot be reached');
      return false;
    }
    if (answer.kind === 'solde') return true;
    if (answer.kind === 'auth') await this.book.stopGate('AUTH', clock);
    else this.logger.warn(`No payout sent: the balance read answered ${answer.kind}`);
    return false;
  }

  /** The one call to `disburse`, after the `SENDING` row committed, its answer written back. */
  private async call({ disbursementId, operationId, msisdn, amountXaf, committedAt }: Taken, clock: Clock, told: Set<string>): Promise<void> {
    let answer: DisburseAnswer = 'not_called';
    if (performance.now() - committedAt <= CALL_WITHIN_MS) {
      try {
        answer = await this.provider.disburse({ msisdn, amountXaf, partnerRef: operationId });
      } catch (error) {
        if (!(error instanceof ProviderUnreachable)) {
          this.reporter.capture(error, { source: 'payment', errorCode: 'PROVIDER_ERROR', operationId, disbursementId });
          this.logger.error(`Payout operation ${operationId}: disburse failed (${error instanceof Error ? error.name : typeof error})`);
        }
        answer = 'unreachable';
      }
    }
    await this.book.writeAnswer(operationId, disbursementId, answer, clock);
    if (await this.book.end(disbursementId, clock)) told.add(disbursementId);
  }
}
