import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/public/index.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { OwnerEntryKind } from '../../generated/prisma/enums.js';
import { firstCollectionAt, Ledger, owedByShops, totals } from '../../ledger/public/index.js';
import { expectedProviderFeeXaf } from '../../orders/public/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { databaseNow } from '../database-clock.js';
import { ownerShareXaf } from '../owner-share.js';
import { daysOverlap, doualaDay, addDays, linesOf, originKindOf, type OwnerFigures, type Period, type Refusal, refusalOf, shareAfter, shownShare, uncoveredDays } from './owner-entry-rule.js';

/** The journal's codes. */
export const PROVIDER_FEE_BOOKED = 'PROVIDER_FEE_BOOKED';
export const OWNER_WITHDRAWAL_BOOKED = 'OWNER_WITHDRAWAL_BOOKED';
export const OWNER_ENTRY_UNDONE = 'OWNER_ENTRY_UNDONE';

/** The rows of a page of `list`. */
export const OWNER_ENTRIES_PAGE = 30;

/**
 * One write of the owner's money at a time, on every instance, to the end of its transaction. 08-17 and
 * 08-18 take the same lock, last, after every row lock (second-wave.md, « One lock order »).
 */
const LOCK_KEY = 'owner-money';
const DAY_MS = 24 * 60 * 60 * 1000;

const SELECT = {
  id: true,
  kind: true,
  amountXaf: true,
  periodFrom: true,
  periodTo: true,
  reason: true,
  createdById: true,
  createdAt: true,
  reversesId: true,
  reverses: { select: { createdAt: true } },
  reversal: { select: { createdAt: true } },
} as const satisfies Prisma.OwnerEntrySelect;
type Selected = Prisma.OwnerEntryGetPayload<{ select: typeof SELECT }>;
/** A row nothing has undone, and which undoes nothing. */
const LIVE = { reversesId: null, reversal: { is: null } } as const satisfies Prisma.OwnerEntryWhereInput;

const dateOf = (day: string): Date => new Date(`${day}T00:00:00Z`);
const dayOf = (date: Date | null): string | null => date?.toISOString().slice(0, 10) ?? null;
/** The days of a fee: the database gives every fee both. */
const periodOf = (fee: { periodFrom: Date | null; periodTo: Date | null }): Period => ({ from: dayOf(fee.periodFrom)!, to: dayOf(fee.periodTo)! });

export type OwnerEntryView = {
  id: string;
  kind: OwnerEntryKind;
  amountXaf: number;
  periodFrom: string | null;
  periodTo: string | null;
  reason: string;
  createdById: string;
  createdAt: Date;
  /** The row this one undoes, with when that one was written. */
  reversesId: string | null;
  reversesAt: Date | null;
  /** When this row was undone. */
  undoneAt: Date | null;
};

export type OwnerEntriesPage = {
  yourShareXaf: number;
  shortXaf: number;
  /** Yesterday in Douala: the last day a fee may cover. */
  lastOverDay: string;
  firstUncoveredDay: string | null;
  feesNotRecordedSince: string | null;
  rows: OwnerEntryView[];
  /** The last row of the page, when older ones exist. */
  next: { createdAt: Date; id: string } | null;
};

export type ExpectedFee = { expectedXaf: number; recordedXaf: number; gapXaf: number };

/** What a confirmation reads before anything is written: the figures are the API's, never the page's. */
export type OwnerEntryPreview = { yourShareXaf: number; yourShareAfterXaf: number; refusal: Refusal | null; expected: { expectedXaf: number; gapXaf: number } | null };

export type NewOwnerEntry = { id: string; kind: OwnerEntryKind; amountXaf: number; period: Period | null; reason: string; confirmed: boolean };

export type RecordOutcome =
  | { outcome: 'recorded' | 'already' | 'idTaken' | 'sameRecently' | 'periodNotOver' | 'periodOverlap' }
  | { outcome: 'refused'; refusal: Refusal };

export type UndoOutcome = 'recorded' | 'already' | 'idTaken' | 'notFound' | 'alreadyUndone' | 'notUndoable';

const view = ({ periodFrom, periodTo, reverses, reversal, ...row }: Selected): OwnerEntryView => ({
  ...row,
  periodFrom: dayOf(periodFrom),
  periodTo: dayOf(periodTo),
  reversesAt: reverses?.createdAt ?? null,
  undoneAt: reversal?.createdAt ?? null,
});

/**
 * What the owner records of MMGate's fees and of their own withdrawals (story 08-16). The only writer
 * of `OwnerEntry`, which is append-only. Nothing here calls the provider or moves money: each row books
 * in our ledger what already happened on MMGate's side, or, for a withdrawal, is about to.
 *
 * One write is one READ COMMITTED transaction: the `owner-money` lock, the row by its id, the checks,
 * the figures (read after the lock), the row, the journal, and the ledger entry last.
 */
@Injectable()
export class OwnerEntries {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly ledger: Ledger,
  ) {}

  /** The figures and a page of rows, newest first (ties by id), read on one snapshot. */
  list(before?: { createdAt: Date; id: string }): Promise<OwnerEntriesPage> {
    return this.read(async (tx) => {
      const today = doualaDay(await databaseNow(tx));
      const { shareXaf } = await this.figures(tx);
      const rows = await tx.ownerEntry.findMany({
        ...(before && { where: { OR: [{ createdAt: { lt: before.createdAt } }, { createdAt: before.createdAt, id: { lt: before.id } }] } }),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: OWNER_ENTRIES_PAGE + 1,
        select: SELECT,
      });
      const page = rows.slice(0, OWNER_ENTRIES_PAGE);
      const last = page.at(-1);
      const fees = await tx.ownerEntry.findMany({ where: { kind: 'FEE', ...LIVE }, select: { periodFrom: true, periodTo: true } });
      const firstMoney = await firstCollectionAt(tx);
      const uncovered = uncoveredDays(fees.map(periodOf), firstMoney && doualaDay(firstMoney), today);
      return {
        ...shownShare(shareXaf),
        lastOverDay: addDays(today, -1),
        firstUncoveredDay: uncovered.first,
        feesNotRecordedSince: uncovered.lateSince,
        rows: page.map(view),
        next: rows.length > page.length && last ? { createdAt: last.createdAt, id: last.id } : null,
      };
    });
  }

  /** The fee expected from the orders paid from `from` to `to`, beside what is recorded of those days. */
  async expectedFee({ from, to }: Period): Promise<ExpectedFee> {
    const expectedXaf = await expectedProviderFeeXaf(this.prisma, from, to);
    const { _sum } = await this.prisma.ownerEntry.aggregate({ where: { kind: 'FEE', ...LIVE, periodFrom: { gte: dateOf(from) }, periodTo: { lte: dateOf(to) } }, _sum: { amountXaf: true } });
    const recordedXaf = _sum.amountXaf ?? 0;
    return { expectedXaf, recordedXaf, gapXaf: recordedXaf - expectedXaf };
  }

  /** What recording `amountXaf` would do to « à vous », and for a fee how it compares with the rates. Writes nothing. */
  preview(kind: OwnerEntryKind, amountXaf: number, period: Period | null): Promise<OwnerEntryPreview> {
    return this.read(async (tx) => {
      const figures = await this.figures(tx);
      const expectedXaf = kind === 'FEE' && period ? await expectedProviderFeeXaf(tx, period.from, period.to) : null;
      return {
        yourShareXaf: shownShare(figures.shareXaf).yourShareXaf,
        yourShareAfterXaf: shownShare(shareAfter(amountXaf, figures.shareXaf, false)).yourShareXaf,
        refusal: refusalOf(kind, amountXaf, figures),
        expected: expectedXaf === null ? null : { expectedXaf, gapXaf: amountXaf - expectedXaf },
      };
    });
  }

  /** Records a fee or a withdrawal once: the same id with the same content again writes nothing. */
  record(actorId: string, { confirmed, period, ...input }: NewOwnerEntry): Promise<RecordOutcome> {
    const { id, kind, amountXaf, reason } = input;
    return this.write(async (tx): Promise<RecordOutcome> => {
      const known = await tx.ownerEntry.findUnique({ where: { id }, select: SELECT });
      if (known) {
        const same = known.reversesId === null && known.kind === kind && known.amountXaf === amountXaf && known.reason === reason && dayOf(known.periodFrom) === (period?.from ?? null) && dayOf(known.periodTo) === (period?.to ?? null);
        return { outcome: same ? 'already' : 'idTaken' };
      }
      const now = await databaseNow(tx);
      if (!confirmed && (await tx.ownerEntry.findFirst({ where: { kind, amountXaf, createdAt: { gt: new Date(now.getTime() - DAY_MS) }, ...LIVE }, select: { id: true } })))
        return { outcome: 'sameRecently' };
      if (period) {
        // A day is recorded once it is over, or its last fees would belong to no record.
        if (period.to >= doualaDay(now)) return { outcome: 'periodNotOver' };
        const fees = await tx.ownerEntry.findMany({ where: { kind: 'FEE', ...LIVE, periodTo: { gte: dateOf(period.from) } }, select: { periodFrom: true, periodTo: true } });
        if (fees.some((fee) => daysOverlap(periodOf(fee), period))) return { outcome: 'periodOverlap' };
      }
      const figures = await this.figures(tx);
      const refusal = refusalOf(kind, amountXaf, figures);
      if (refusal) return { outcome: 'refused', refusal };
      await tx.ownerEntry.create({
        data: { ...input, periodFrom: period && dateOf(period.from), periodTo: period && dateOf(period.to), createdById: actorId, createdAt: now },
        select: { id: true },
      });
      // The journal code is a choice of two constants, which the web's scan of audit codes can read.
      const fee = kind === 'FEE';
      await this.book(tx, { actorId, action: fee ? PROVIDER_FEE_BOOKED : OWNER_WITHDRAWAL_BOOKED, id, kind, amountXaf, reason, shareXaf: figures.shareXaf });
      return { outcome: 'recorded' };
    });
  }

  /** Undoes the row `entryId` by a new one, `id`: the same amount and days, the reverse ledger entry. Once. */
  undo(actorId: string, entryId: string, { id, reason }: { id: string; reason: string }): Promise<UndoOutcome> {
    return this.write(async (tx): Promise<UndoOutcome> => {
      const known = await tx.ownerEntry.findUnique({ where: { id }, select: SELECT });
      if (known) return known.reversesId === entryId && known.reason === reason ? 'already' : 'idTaken';
      const first = await tx.ownerEntry.findUnique({ where: { id: entryId }, select: SELECT });
      if (!first) return 'notFound';
      if (first.reversesId !== null) return 'notUndoable';
      if (first.reversal) return 'alreadyUndone';
      const { kind, amountXaf, periodFrom, periodTo } = first;
      const { shareXaf } = await this.figures(tx);
      await tx.ownerEntry.create({ data: { id, kind, amountXaf, periodFrom, periodTo, reversesId: entryId, reason, createdById: actorId, createdAt: await databaseNow(tx) }, select: { id: true } });
      await this.book(tx, { actorId, action: OWNER_ENTRY_UNDONE, id, kind, amountXaf, reason, shareXaf, reversesId: entryId });
      return 'recorded';
    });
  }

  /** The journal line, then the ledger entry, last: a refused entry leaves neither row nor line. */
  private async book(
    tx: Prisma.TransactionClient,
    { actorId, action, id, kind, amountXaf, reason, shareXaf, reversesId }: { actorId: string; action: string; id: string; kind: OwnerEntryKind; amountXaf: number; reason: string; shareXaf: number; reversesId?: string },
  ): Promise<void> {
    const undoing = reversesId !== undefined;
    await this.audit.record(tx, {
      actorId,
      action,
      subjectType: 'OwnerEntry',
      subjectId: id,
      reason,
      before: { yourShareXaf: shownShare(shareXaf).yourShareXaf },
      // An undo's action names neither its kind nor the line it undoes: both are here.
      after: { yourShareXaf: shownShare(shareAfter(amountXaf, shareXaf, undoing)).yourShareXaf, amountXaf, ...(undoing && { kind, reversesId }) },
    });
    // The id is new under the lock: an entry already booked for it is a fault, never « done ».
    const posted = await this.ledger.post(tx, { origin: { kind: originKindOf(kind), id }, lines: linesOf(kind, amountXaf, undoing) });
    if (posted !== 'posted') throw new Error(`Ledger origin ${originKindOf(kind)} ${id} was already booked`);
  }

  /** MMGate's balance by our ledger, and « à vous ». */
  private async figures(tx: Prisma.TransactionClient): Promise<OwnerFigures> {
    const accounts = await totals(tx);
    return { cashXaf: accounts.PROVIDER_CASH, shareXaf: ownerShareXaf(accounts, await owedByShops(tx)) };
  }

  private write<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${LOCK_KEY}))`;
        return work(tx);
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  private read<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(work, { isolationLevel: 'RepeatableRead' });
  }
}
