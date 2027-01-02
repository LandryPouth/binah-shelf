import { Inject, Injectable, Logger } from '@nestjs/common';
import { AuditService, SYSTEM_ACTOR_ID } from '../../audit/public/index.js';
import { formatPrice } from '../../common/format.js';
import { deliver } from '../../common/mail/deliver-later.js';
import { MailSender } from '../../common/mail/mail-sender.js';
import { composeMail, type MailRequest, recipientLocale, webLink } from '../../common/mail/templates.js';
import { ErrorReporter } from '../../common/reporting/error-reporter.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { ReconciliationVerdict } from '../../generated/prisma/enums.js';
import { adminContacts } from '../../identity/public/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { databaseNow } from '../database-clock.js';
import { PAYMENT_PROVIDER, type PaymentProvider, ProviderUnreachable } from '../provider/payment-provider.js';
import { type Facts, factsOf, type Gaps, moneyOf, sameMoney } from './reconciliation-facts.js';
import { feeMaxBps, isSameTrouble, isTrouble, sameHoles, type Trouble, verdictOf } from './reconciliation-rule.js';

/** A test adds an offset to the database's time; the job reads it as it is. */
export type Clock = (databaseTime: Date) => Date;
export const DATABASE_CLOCK: Clock = (time) => time;

export type Failure = 'UNREACHABLE' | 'REFUSED' | 'NOT_A_BALANCE' | 'MOVING';

/** What one comparison gave: a verdict with its figures, or why there is none. The lists are ours: kept either way. */
export type Outcome = { gaps: Gaps } & ({ failure: Failure } | { failure: null; verdict: ReconciliationVerdict; differenceXaf: bigint; soldeXaf: bigint; facts: Facts });

/** What one try of the night did: wrote its result, found the night already compared, or failed. */
export type Night = 'done' | 'failed' | 'already';

/** Money still moving between the two snapshots: all is read again, this many times. */
const READ_AGAIN = 3;
/** Africa/Douala keeps UTC+1 all year. */
const DOUALA_MS = 3_600_000;
/** The last try of a night, in Douala: still failed then, the owner is told. */
export const LAST_TRY_HOUR = 8;
/** The job fires by the machine's clock: the database's may read a little before the hour. */
const CLOCK_SLACK_MS = 5 * 60_000;
/** The same trouble is said again after this many nights. */
const REMIND_DAYS = 7;
const DAY_MS = 24 * 3_600_000;
/** A run is kept this long; the last one always. */
const KEEP_DAYS = 400;

/** The day in Douala of `now`, as a `@db.Date` column holds it. */
export const doualaDay = (now: Date): Date => new Date(`${new Date(now.getTime() + DOUALA_MS).toISOString().slice(0, 10)}T00:00:00.000Z`);
export const doualaHour = (now: Date): number => new Date(now.getTime() + DOUALA_MS).getUTCHours();

/** What is reported of a run: its code only, never an amount, a name nor a number. */
export class ReconciliationProblem extends Error {
  constructor(code: string) {
    super(`reconciliation: ${code}`);
    this.name = 'ReconciliationProblem';
  }
}

/**
 * The comparison of our ledger with MMGate's balance (story 08-09). It changes no money, no operation
 * and no order: it writes its `ReconciliationRun`, and a journal line when the owner is told.
 */
@Injectable()
export class Reconciliation {
  private readonly logger = new Logger(Reconciliation.name);
  /** Read at start: a wrong value stops the API, naming the variable. */
  private readonly feeBps = feeMaxBps();
  /** The wait before money still moving is read again: a minute at night, short when the owner waits. A test sets 0. */
  readonly pauses = { nightMs: 60_000, byHandMs: 2_000 };

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    private readonly audit: AuditService,
    private readonly mail: MailSender,
    private readonly reporter: ErrorReporter,
  ) {}

  /** The simulated balance is invented (always 0): it is never the night's, and nobody is told of it. */
  get simulated(): boolean {
    return this.provider.name === 'simulated';
  }

  /** A snapshot that cannot write: every figure of it is of the same instant. */
  snapshot<T>(read: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        return read(tx);
      },
      { isolationLevel: 'RepeatableRead', timeout: 60_000 },
    );
  }

  /** One comparison: our side, MMGate's balance outside any transaction, our side again; moved meanwhile, all of it again. */
  async compare(pauseMs: number): Promise<Outcome> {
    for (let again = 0; ; again++) {
      const facts = await this.snapshot((tx) => factsOf(tx, this.feeBps));
      const { gaps } = facts;
      let answer;
      try {
        answer = await this.provider.balance();
      } catch (error) {
        if (error instanceof ProviderUnreachable) {
          this.logger.warn(`Comparison: the provider cannot be reached (${error.reason})`);
          return { failure: 'UNREACHABLE', gaps };
        }
        // Anything else gives no balance either: the night keeps it, so that it is said. Its name only.
        this.logger.error(`Comparison: the balance read failed (${error instanceof Error ? error.name : typeof error})`);
        this.reporter.capture(error, { source: 'payment', errorCode: 'PROVIDER_ERROR' });
        return { failure: 'NOT_A_BALANCE', gaps };
      }
      const soldeXaf = answer.kind === 'solde' ? this.francs(answer.amount) : null;
      if (soldeXaf === null) {
        this.logger.error(`Comparison: the balance read answered ${answer.kind}`);
        // `auth`: our token is refused, which the owner fixes, not MMGate.
        return { failure: answer.kind === 'auth' ? 'REFUSED' : 'NOT_A_BALANCE', gaps };
      }
      if (sameMoney(facts, await this.snapshot(moneyOf))) return { failure: null, ...verdictOf({ ...facts, soldeXaf }), soldeXaf, facts, gaps };
      if (again === READ_AGAIN) return { failure: 'MOVING', gaps };
      await new Promise((resolve) => setTimeout(resolve, pauseMs));
    }
  }

  /** `SOLDE` in whole francs, rounded down, what is dropped said in the log; null when no number holds it. */
  private francs(amount: number): bigint | null {
    const whole = Math.floor(amount);
    if (!Number.isSafeInteger(whole)) return null;
    if (whole !== amount) this.logger.log(`SOLDE has decimals: ${(amount - whole).toFixed(2)} F left out`);
    return BigInt(whole);
  }

  /** The night's try: nothing once the night has a verdict, else one comparison on the night's one row. */
  async night(clock: Clock = DATABASE_CLOCK): Promise<Night> {
    const now = clock(await databaseNow(this.prisma));
    const day = doualaDay(now);
    await this.purge(now);
    const known = await this.prisma.reconciliationRun.findFirst({ where: { kind: 'NIGHTLY', day }, select: { verdict: true } });
    if (known?.verdict) return 'already';

    const outcome = await this.compare(this.pauses.nightMs);
    const at = clock(await databaseNow(this.prisma));
    const lastTry = doualaHour(new Date(now.getTime() + CLOCK_SLACK_MS)) >= LAST_TRY_HOUR;
    const written = await this.prisma.$transaction(async (tx) => {
      // The night's row, as it is now: another try may have ended it meanwhile.
      const row = await tx.reconciliationRun.findFirst({ where: { kind: 'NIGHTLY', day }, select: { id: true, verdict: true, attempts: true, toldAt: true } });
      if (row?.verdict) return null;
      const tell = !this.simulated && !row?.toldAt && (await this.owes(tx, day, outcome, lastTry));
      const data = { ...columnsOf(outcome), updatedAt: at };
      if (!row) {
        const { id } = await tx.reconciliationRun.create({ data: { ...data, kind: 'NIGHTLY', day, createdAt: at }, select: { id: true } });
        return { id, tell };
      }
      // Only while it still has no verdict: one stored since the read above stays as it is.
      const { count } = await tx.reconciliationRun.updateMany({ where: { id: row.id, verdict: null }, data: { ...data, attempts: row.attempts + 1 } });
      return count === 1 ? { id: row.id, tell } : null;
    });
    if (!written) return 'already';
    // Told once an email has left: none, and the next night says it.
    if (written.tell && (await this.tell(outcome))) {
      await this.prisma.$transaction(async (tx) => {
        // A silent MMGate is not a difference found: no journal line for it.
        if (outcome.failure === null) await this.journal(tx, written.id, outcome);
        await tx.reconciliationRun.update({ where: { id: written.id }, data: { toldAt: at, updatedAt: at } });
      });
    }
    return outcome.failure === null ? 'done' : 'failed';
  }

  /**
   * One comparison the owner asks for: kept as `BY_HAND`, telling nobody, never the night's row. One a
   * minute for everyone: refused while another is under way or less than a minute old.
   */
  async byHand(): Promise<{ id: string } | { retryAt: Date }> {
    return this.prisma.$transaction(
      async (tx) => {
        const [lock] = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext('reconciliation-by-hand')) AS "locked"`;
        const now = await databaseNow(tx);
        if (!lock?.locked) return { retryAt: new Date(now.getTime() + 60_000) };
        const last = await tx.reconciliationRun.findFirst({ where: { kind: 'BY_HAND' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
        if (last && now.getTime() - last.createdAt.getTime() < 60_000) return { retryAt: new Date(last.createdAt.getTime() + 60_000) };
        const outcome = await this.compare(this.pauses.byHandMs);
        const at = await databaseNow(this.prisma);
        // Its own transaction: committed before the lock is freed.
        const { id } = await this.prisma.reconciliationRun.create({ data: { ...columnsOf(outcome), kind: 'BY_HAND', day: doualaDay(at), createdAt: at, updatedAt: at }, select: { id: true } });
        return { id };
      },
      { timeout: 5 * 60_000 },
    );
  }

  /** Whether this night is to be said: when the trouble starts or changes, then every 7 nights while it is the same. */
  private async owes(tx: Prisma.TransactionClient, day: Date, outcome: Outcome, lastTry: boolean): Promise<boolean> {
    const silent = outcome.failure !== null;
    if (silent ? !lastTry : !isTrouble({ verdict: outcome.verdict, gapCount: gapCountOf(outcome.gaps) })) return false;
    const last = await tx.reconciliationRun.findFirst({
      where: { kind: 'NIGHTLY', day: { lt: day }, toldAt: { not: null }, verdict: silent ? null : { not: null } },
      orderBy: { day: 'desc' },
    });
    if (!last || day.getTime() - last.day.getTime() >= REMIND_DAYS * DAY_MS) return true;
    // Fine since then: the trouble ended, this one starts. A night for either trouble (a silent one says
    // nothing either way); a comparison by hand made since that email, for a difference or a hole.
    const nights: Prisma.ReconciliationRunWhereInput = { kind: 'NIGHTLY', day: { gt: last.day, lt: day } };
    const fine: Prisma.ReconciliationRunWhereInput = silent
      ? { ...nights, verdict: { not: null } }
      : { verdict: { in: ['MATCH', 'IN_FLIGHT', 'FEES'] }, gapCount: 0, OR: [nights, { kind: 'BY_HAND', createdAt: { gt: last.toldAt! } }] };
    if (await tx.reconciliationRun.count({ where: fine })) return true;
    const { unbooked, stray, payouts } = outcome.gaps;
    const before = gapsOf(last.gaps);
    // Silent for another reason is another trouble: a refused token is the owner's to fix.
    if (outcome.failure !== null) return outcome.failure !== last.failure || !(sameHoles(unbooked, before.unbooked) && sameHoles(stray, before.stray) && sameHoles(payouts, before.payouts));
    const now: Trouble = { ...outcome.facts, verdict: outcome.verdict, differenceXaf: outcome.differenceXaf, unbooked, stray, payouts };
    // A run with a verdict has all its figures (the table's CHECK).
    const then: Trouble = {
      verdict: last.verdict!,
      differenceXaf: last.differenceXaf!,
      feeMaxXaf: last.feeMaxXaf!,
      inFlightOutXaf: last.inFlightOutXaf!,
      inFlightInXaf: last.inFlightInXaf!,
      unbooked: before.unbooked,
      stray: before.stray,
      payouts: before.payouts,
    };
    return !isSameTrouble(then, now);
  }

  private journal(tx: Prisma.TransactionClient, runId: string, outcome: Outcome & { failure: null }): Promise<void> {
    const { verdict, differenceXaf, soldeXaf, facts, gaps } = outcome;
    return this.audit.record(tx, {
      actorId: SYSTEM_ACTOR_ID,
      action: 'RECONCILIATION_DRIFT',
      subjectType: 'ReconciliationRun',
      subjectId: runId,
      after: {
        verdict,
        differenceXaf: Number(differenceXaf),
        soldeXaf: Number(soldeXaf),
        cashXaf: Number(facts.cashXaf),
        unbooked: gaps.unbooked.count,
        stray: gaps.stray.count,
        payouts: gaps.payouts.count,
      },
    });
  }

  /**
   * The report and one email to each admin with a confirmed address; whether at least one left. An email
   * that fails is logged: « À traiter » is what lasts.
   */
  private async tell(outcome: Outcome): Promise<boolean> {
    const codes = [
      ...(outcome.failure !== null ? ['RECONCILIATION_NO_ANSWER'] : outcome.verdict === 'DRIFT' ? ['RECONCILIATION_DRIFT'] : []),
      ...(gapCountOf(outcome.gaps) > 0 ? ['RECONCILIATION_GAP'] : []),
    ];
    for (const errorCode of codes) {
      this.logger.warn(`Comparison of the night: ${errorCode}`);
      this.reporter.capture(new ReconciliationProblem(errorCode), { source: 'payment', errorCode });
    }
    const admins = await adminContacts(this.prisma);
    if (admins.length === 0) this.logger.warn('No admin with a confirmed address to tell of the comparison');
    const left = await Promise.all(
      admins.map((admin) => {
        const locale = recipientLocale(admin.locale);
        const request: MailRequest = { ...mailOf(outcome, locale), link: webLink('/admin/money', locale) };
        return deliver(this.mail, this.logger, () => composeMail(admin.email, locale, request), 'Reconciliation email not delivered', {});
      }),
    );
    return left.includes(true);
  }

  private async purge(now: Date): Promise<void> {
    const last = await this.prisma.reconciliationRun.findFirst({ orderBy: { createdAt: 'desc' }, select: { id: true } });
    if (!last) return;
    await this.prisma.reconciliationRun.deleteMany({ where: { id: { not: last.id }, createdAt: { lt: new Date(now.getTime() - KEEP_DAYS * DAY_MS) } } });
  }
}

/** A failure as the messages name it. */
const FAILURE_WORDS: Record<Failure, string> = { UNREACHABLE: 'noAnswer', REFUSED: 'refused', NOT_A_BALANCE: 'invalid', MOVING: 'moving' };

function mailOf(outcome: Outcome, locale: 'fr' | 'en'): Pick<MailRequest, 'key' | 'params'> {
  const { unbooked, stray, payouts } = outcome.gaps;
  const gaps = { unbooked: unbooked.count, stray: stray.count, payouts: payouts.count };
  if (outcome.failure !== null) return { key: 'moneyNoAnswer', params: { ...gaps, failure: FAILURE_WORDS[outcome.failure] } };
  const price = (xaf: bigint) => formatPrice(locale, Number(xaf));
  const { cashXaf, paidNotBookedXaf, inFlightInXaf, inFlightOutXaf } = outcome.facts;
  // The ledger's cash as « Argent » and the journal say it; what has left MMGate and is not written yet is named.
  const figures = { solde: price(outcome.soldeXaf), cash: price(cashXaf), gone: paidNotBookedXaf > 0n ? 'some' : 'none', paid: price(paidNotBookedXaf) };
  if (outcome.verdict !== 'DRIFT') return { key: 'moneyGaps', params: { ...figures, ...gaps } };
  const more = outcome.differenceXaf > 0n;
  // The money under way the gap may hold, as « Argent » names it: the owner is asked to record fees, never a payout.
  const underWay = more ? inFlightInXaf : inFlightOutXaf;
  const way = underWay > 0n ? (more ? 'in' : 'out') : 'none';
  return { key: 'moneyDrift', params: { ...figures, ...gaps, amount: price(more ? outcome.differenceXaf : -outcome.differenceXaf), direction: more ? 'more' : 'less', way, underWay: price(underWay) } };
}

export const gapCountOf = ({ unbooked, stray, payouts }: Gaps): number => unbooked.count + stray.count + payouts.count;
export const gapsOf = (stored: Prisma.JsonValue): Gaps => stored as unknown as Gaps;

/** What a run keeps of its outcome. */
function columnsOf(outcome: Outcome) {
  const seen =
    outcome.failure === null
      ? {
          verdict: outcome.verdict,
          failure: null,
          soldeXaf: outcome.soldeXaf,
          cashXaf: outcome.facts.cashXaf,
          paidNotBookedXaf: outcome.facts.paidNotBookedXaf,
          inFlightOutXaf: outcome.facts.inFlightOutXaf,
          inFlightInXaf: outcome.facts.inFlightInXaf,
          feeMaxXaf: outcome.facts.feeMaxXaf,
          differenceXaf: outcome.differenceXaf,
        }
      : { failure: outcome.failure };
  return { ...seen, gaps: outcome.gaps as unknown as Prisma.InputJsonObject, gapCount: gapCountOf(outcome.gaps) };
}

