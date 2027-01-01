import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { randomUUID } from 'node:crypto';
import { CRON_LOCK, type CronRun, withCronLock } from '../../common/cron-lock.js';
import { ErrorReporter } from '../../common/reporting/error-reporter.js';
import { Prisma } from '../../generated/prisma/client.js';
import { balanceOf, credit, debit, Ledger, shopsWithAtLeast } from '../../ledger/public/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { databaseNow } from '../database-clock.js';
import { type Clock, DATABASE_CLOCK } from '../disbursements/disbursement-book.js';
import { Disbursements } from '../disbursements/disbursements.service.js';
import { MONEY_OUT_CONFIG, type MoneyOutConfig } from '../disbursements/money-out.config.js';
import { payoutNumberReady } from '../payout-number.js';
import { PAYOUT_BATCH_CONFIG, type PayoutBatchConfig } from './payout-batch.config.js';
import { batchHour, batchLimitXaf, doualaDay, fullRoomAt, isLastPass, numberRefused, PAYOUT_MIN_XAF, payoutAmountXaf, payoutCapXaf, payoutTurn, previousLastPassAt } from './payout-rule.js';

/** The job's name in the scheduler, so a test can see it (and stop it). */
export const PAYOUT_BATCH_JOB = 'payoutBatch';

/** A shop whose payout did not fit in the day's room. `overdue`: its money was already due on an earlier day; `hold`: nothing behind it is queued. */
type NoRoom = { overdue: boolean; hold: boolean };

/** `Payout.day` of `at`. */
const dayOf = (at: Date): Date => new Date(`${doualaDay(at)}T00:00:00Z`);

/** A payout not ended yet: at most one per shop (`Payout_one_unfinished`). */
export const UNFINISHED_PAYOUT = ['QUEUED', 'HELD', 'UNKNOWN'] as const;

/**
 * The 10:00 payouts (story 08-06): every 10 minutes from 10:00 to 11:50 in Douala, each shop with
 * 500 F or more available gets one payout for the day. It queues only (08-14's `queue`), with the
 * ledger's `PAYOUT_QUEUED`, one transaction per shop; no call to the provider. The first pass does the
 * work, the later ones catch up; the database refuses a second payout of a day whoever runs it.
 */
@Injectable()
export class PayoutBatch {
  private readonly logger = new Logger(PayoutBatch.name);
  /** The day whose last pass ran here, and the shops said to wait on `saidDay`. A restart forgets, and may say one once more. */
  private lastPassDay = '';
  private saidDay = '';
  private readonly said = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: Ledger,
    private readonly doors: Disbursements,
    @Inject(MONEY_OUT_CONFIG) private readonly money: MoneyOutConfig,
    @Inject(PAYOUT_BATCH_CONFIG) private readonly config: PayoutBatchConfig,
    private readonly reporter: ErrorReporter,
  ) {}

  // Not scheduled in tests: every e2e app would pay the shared database's shops.
  @Cron('0 */10 10-11 * * *', { name: PAYOUT_BATCH_JOB, timeZone: 'Africa/Douala', disabled: process.env.NODE_ENV === 'test' })
  async run(): Promise<CronRun<void> | { status: 'failed' }> {
    try {
      return await withCronLock(this.prisma, CRON_LOCK.PAYOUT_BATCH, () => this.pass());
    } catch (error) {
      // `withCronLock` reported it; the next pass takes what is still due.
      this.logger.error(`Payout batch failed: ${error instanceof Error ? error.name : typeof error}`);
      return { status: 'failed' };
    }
  }

  /** Whether what is queued may leave here: the environment's switch and the gate. */
  async sendingStopped(): Promise<boolean> {
    return !this.money.enabled || (await this.doors.gate()).stopped;
  }

  /** Whether payouts may be queued and leave here at all: the batch, and what stops the sends. */
  async paused(): Promise<boolean> {
    return !this.config.enabled || (await this.sendingStopped());
  }

  /** The most one payout can be here; under 500 F, none is ever queued. */
  capXaf(): number {
    return payoutCapXaf(this.money.dailyMaxXaf);
  }

  /** One pass. `clock` lets a test add an offset to the database's time. */
  async pass(clock: Clock = DATABASE_CLOCK): Promise<void> {
    // The hour is the database's, whatever clock woke the job.
    const now = clock(await databaseNow(this.prisma));
    if (!batchHour(now) || (await this.paused())) return;
    // `MONEY_OUT_DAILY_MAX_XAF` too low for any payout: no shop would ever be paid, so it is said.
    if (this.capXaf() < PAYOUT_MIN_XAF) {
      this.logger.error(`Payout batch: the day’s limit leaves under ${PAYOUT_MIN_XAF} F a payout, none is queued`);
      this.reporter.capture(new Error('PAYOUT_BATCH_LIMIT_TOO_LOW'), { source: 'payment', errorCode: 'PAYOUT_BATCH_LIMIT_TOO_LOW' });
      return;
    }
    const lastPass = isLastPass(now);
    // Yesterday's last pass did not run here: who waited then is said now.
    const unsaid = this.lastPassDay !== doualaDay(previousLastPassAt(now));
    for (const storeId of await this.candidates()) {
      // Read again for each shop: a gate stopped in the middle of a pass queues nothing more.
      if (await this.paused()) return;
      try {
        const noRoom = await this.payShop(storeId, clock);
        if (!noRoom) continue;
        if (lastPass || (unsaid && noRoom.overdue)) this.sayWaiting(storeId, now);
        // It keeps its turn: the shops behind would take the room as it frees itself, every day.
        if (noRoom.hold) break;
      } catch (error) {
        // Another batch was first (the day's or the unfinished one's unique index): rolled back whole.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') continue;
        this.logger.error(`Payout of shop ${storeId}: ${error instanceof Error ? error.name : typeof error}`);
        this.reporter.capture(error, { source: 'payment', errorCode: 'PAYOUT_BATCH_FAILED', storeId });
      }
    }
    if (lastPass) this.lastPassDay = doualaDay(now);
  }

  /** A shop's money had no room on a whole day: said once a day. */
  private sayWaiting(storeId: string, now: Date): void {
    const day = doualaDay(now);
    if (this.saidDay !== day) this.said.clear();
    this.saidDay = day;
    if (this.said.has(storeId)) return;
    this.said.add(storeId);
    this.logger.warn(`Payout of shop ${storeId}: no room for it in the day’s limit`);
    this.reporter.capture(new Error('PAYOUT_BATCH_WAITING'), { source: 'payment', errorCode: 'PAYOUT_BATCH_WAITING', storeId });
  }

  /**
   * The shops with 500 F available, the one whose latest payout is the oldest first, whatever became
   * of it: one that fails every day goes behind the others like any other. Without a payout, a shop
   * counts from its first number, so a new one does not pass before those already waiting. Nothing is
   * locked nor decided: each is read again on its turn.
   */
  private async candidates(): Promise<string[]> {
    const storeIds = await shopsWithAtLeast(this.prisma, 'SHOP_AVAILABLE', PAYOUT_MIN_XAF);
    const where = { storeId: { in: storeIds } };
    const [numbers, payouts] = await Promise.all([
      this.prisma.payoutNumber.groupBy({ by: ['storeId'], where, _min: { createdAt: true } }),
      this.prisma.payout.groupBy({ by: ['storeId'], where, _max: { createdAt: true } }),
    ]);
    // The second list wins: a payout says more than the number.
    const since = new Map([...numbers.map((row) => [row.storeId, row._min.createdAt!.getTime()] as const), ...payouts.map((row) => [row.storeId, row._max.createdAt!.getTime()] as const)]);
    return storeIds.sort((a, b) => (since.get(a) ?? 0) - (since.get(b) ?? 0) || a.localeCompare(b));
  }

  /** One shop's payout of the day, whole or not at all. READ COMMITTED: each read sees what committed before it. */
  private async payShop(storeId: string, clock: Clock): Promise<NoRoom | undefined> {
    return this.prisma.$transaction(
      async (tx): Promise<NoRoom | undefined> => {
        // First statement (its contract): the shop's advisory lock, then its row `FOR SHARE`.
        const number = await payoutNumberReady(tx, storeId);
        if (!number) return;
        // Raised before the balance is read: the shop's writes and another payout wait.
        await tx.$queryRaw`SELECT "id" FROM "Store" WHERE "id" = ${storeId}::uuid FOR NO KEY UPDATE`;
        const now = clock(await databaseNow(tx));
        const day = dayOf(now);
        if (await tx.payout.count({ where: { storeId, OR: [{ day }, { status: { in: [...UNFINISHED_PAYOUT] } }] } })) return;
        // MMGate refused this number (310): nothing more to it until it changes, or 08-19 clears it.
        const latest = await tx.payout.findFirst({ where: { storeId }, orderBy: [{ day: 'desc' }], select: { status: true, reason: true, numberClearedAt: true, payoutNumber: { select: { msisdn: true } } } });
        if (numberRefused(latest, number.msisdn)) return;
        const wantedXaf = payoutAmountXaf(await balanceOf(tx, 'SHOP_AVAILABLE', { storeId }), this.capXaf());
        if (wantedXaf === null) return;
        const limitXaf = batchLimitXaf(this.money.dailyMaxXaf);
        const { payoutsXaf, otherXaf } = await this.doors.usedXaf(tx, now);
        const roomXaf = limitXaf - payoutsXaf - otherXaf;
        let amountXaf = wantedXaf;
        if (wantedXaf > roomXaf) {
          // Due before today: 500 F were there at yesterday's last pass, and yesterday paid it nothing.
          const before = previousLastPassAt(now);
          const overdue = !(await tx.payout.count({ where: { storeId, day: dayOf(before) } })) && (await balanceOf(tx, 'SHOP_AVAILABLE', { storeId }, before)) >= PAYOUT_MIN_XAF;
          const turn = payoutTurn({ amountXaf: wantedXaf, roomXaf, laterRoomXaf: await this.doors.roomXaf(tx, fullRoomAt(now), limitXaf), payoutsXaf, overdue });
          if (typeof turn === 'string') return { overdue, hold: turn === 'HOLD' };
          amountXaf = turn;
        }

        const id = randomUUID();
        const queued = await this.doors.queue(tx, { kind: 'SHOP', originId: id, operator: number.operator, msisdn: number.msisdn, amountXaf });
        if (queued.outcome !== 'queued') throw new Error(`Payout ${id}: its disbursement was already there`);
        await tx.payout.create({ data: { id, storeId, day, amountXaf, payoutNumberId: number.payoutNumberId, disbursementId: queued.id, createdAt: now } });
        await this.ledger.post(tx, {
          origin: { kind: 'PAYOUT_QUEUED', id: queued.id },
          lines: [debit('SHOP_AVAILABLE', amountXaf, { storeId }), credit('PAYOUT_IN_FLIGHT', amountXaf, { storeId })],
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}
