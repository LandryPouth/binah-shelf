import { credit, debit, type LedgerAccount, type LedgerLine, type LedgerOriginKind } from '../../ledger/public/index.js';
import type { OwnerEntryKind } from '../../generated/prisma/enums.js';

/*
 * What the owner records of money that moved outside the application (story 08-16): MMGate's fee,
 * taken from our balance by itself, and the owner's withdrawal, made on MMGate's dashboard. Pure: the
 * service reads the figures under its lock and hands them here. Whole CFA francs.
 */

export const ENTRY_AMOUNT_MAX = 100_000_000;
/** « Fees not recorded for more than 7 days » (spec, Edge Cases). */
export const FEES_LATE_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;
/** Africa/Douala keeps West Africa Time all year: UTC+1, no daylight saving. */
const DOUALA_OFFSET_MS = 60 * 60 * 1000;

/** The day in Douala, `YYYY-MM-DD`. */
export const doualaDay = (at: Date): string => new Date(at.getTime() + DOUALA_OFFSET_MS).toISOString().slice(0, 10);

/** The calendar day `days` after `day`. */
export const addDays = (day: string, days: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** How many days from `from` to `to`, both included. */
export const daysBetween = (from: string, to: string): number => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS + 1;

export type Period = { from: string; to: string };

/** Both ends included: one shared day is an overlap. */
export const daysOverlap = (a: Period, b: Period): boolean => a.from <= b.to && b.from <= a.to;

/** The account a kind debits; the credit is the cash. */
const COST_ACCOUNT: Record<OwnerEntryKind, LedgerAccount> = { FEE: 'PROVIDER_FEES', WITHDRAWAL: 'OWNER_WITHDRAWN' };
const ORIGIN: Record<OwnerEntryKind, LedgerOriginKind> = { FEE: 'PROVIDER_FEE', WITHDRAWAL: 'OWNER_WITHDRAWAL' };

export const originKindOf = (kind: OwnerEntryKind): LedgerOriginKind => ORIGIN[kind];

/** The entry of one row: out of the cash, or back into it when the row undoes another. */
export function linesOf(kind: OwnerEntryKind, amountXaf: number, undoing: boolean): LedgerLine[] {
  const [to, from]: [LedgerAccount, LedgerAccount] = undoing ? ['PROVIDER_CASH', COST_ACCOUNT[kind]] : [COST_ACCOUNT[kind], 'PROVIDER_CASH'];
  return [debit(to, amountXaf), credit(from, amountXaf)];
}

/** MMGate's balance by our ledger, and « à vous », signed. */
export type OwnerFigures = { cashXaf: number; shareXaf: number };

/** What cannot be recorded, with the most that could be. */
export type Refusal = { code: 'ABOVE_YOUR_SHARE' | 'ABOVE_CASH'; amountXaf: number };

/**
 * A withdrawal never takes more than « à vous », so never the money of a reader or a shop. A fee is
 * MMGate's, already taken: only the cash bounds it. An undo gives back what its row booked: no bound.
 */
export function refusalOf(kind: OwnerEntryKind, amountXaf: number, { cashXaf, shareXaf }: OwnerFigures): Refusal | null {
  if (kind === 'WITHDRAWAL') return amountXaf > Math.max(0, shareXaf) ? { code: 'ABOVE_YOUR_SHARE', amountXaf: Math.max(0, shareXaf) } : null;
  return amountXaf > cashXaf ? { code: 'ABOVE_CASH', amountXaf: Math.max(0, cashXaf) } : null;
}

/** « À vous », signed, once the row is booked. */
export const shareAfter = (amountXaf: number, shareXaf: number, undoing: boolean): number => (undoing ? shareXaf + amountXaf : shareXaf - amountXaf);

/** « À vous » as shown and journaled: never below 0, what is missing beside it. */
export const shownShare = (shareXaf: number): { yourShareXaf: number; shortXaf: number } => ({ yourShareXaf: Math.max(0, shareXaf), shortXaf: Math.max(0, -shareXaf) });

/**
 * `first`: the first finished day no fee covers since the first money received, whatever the size of
 * the hole, for the days to type. `lateSince`: the same day once more than 7 such days are left in all,
 * wherever the holes are, for the warning: fees recorded last week do not cover the months before.
 * `covered` holds the periods of the fees that count (not undone). Both are null when every finished day
 * is covered or nothing was ever received.
 */
export function uncoveredDays(covered: readonly Period[], firstMoneyDay: string | null, today: string): { first: string | null; lateSince: string | null } {
  if (!firstMoneyDay) return { first: null, lateSince: null };
  let day = firstMoneyDay;
  let first: string | null = null;
  let uncovered = 0;
  // Today closes the last hole: it is not over, so no fee covers it.
  for (const { from, to } of [...covered, { from: today, to: today }].sort((a, b) => a.from.localeCompare(b.from))) {
    if (from > day) {
      first ??= day;
      uncovered += daysBetween(day, addDays(from, -1));
    }
    if (to >= day) day = addDays(to, 1);
  }
  return { first, lateSince: uncovered > FEES_LATE_DAYS ? first : null };
}
