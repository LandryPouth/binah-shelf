import type { LedgerAccount } from '../generated/prisma/enums.js';

/*
 * The ledger's lines (story 08-04). A caller never writes a sign: it says `debit` or `credit` with a
 * positive whole number of francs. In the database a debit is positive and a credit negative.
 */

export type LedgerLine = {
  account: LedgerAccount;
  side: 'DEBIT' | 'CREDIT';
  /** Whole CFA francs, above 0. */
  amountXaf: number;
  /** The order and the shop the money is about: which of them an account needs, the database checks. */
  orderId?: string;
  storeId?: string;
};

/** Whose money: `balanceOf`'s filter too. */
export type LedgerOwner = { orderId?: string; storeId?: string };

/** The accounts that grow by a debit; every other one grows by a credit. */
const DEBIT_ACCOUNTS: readonly LedgerAccount[] = ['PROVIDER_CASH', 'PROVIDER_FEES', 'OWNER_WITHDRAWN'];

export const debit = (account: LedgerAccount, amountXaf: number, of: LedgerOwner = {}): LedgerLine => ({ account, side: 'DEBIT', amountXaf, ...of });
export const credit = (account: LedgerAccount, amountXaf: number, of: LedgerOwner = {}): LedgerLine => ({ account, side: 'CREDIT', amountXaf, ...of });

/** As stored: debit +, credit −. */
export const signedXaf = (line: LedgerLine): number => (line.side === 'DEBIT' ? line.amountXaf : -line.amountXaf);

/** A stored (signed) sum read on the account's natural side: money held reads +, a shop's debt −. */
export function naturalXaf(account: LedgerAccount, signedSum: number): number {
  return DEBIT_ACCOUNTS.includes(account) || signedSum === 0 ? signedSum : -signedSum;
}

/**
 * Refuses, before anything is written, what is not an entry: an amount that is not a whole number
 * above 0, fewer than two lines, or debits that are not the credits. Summed in integers: no rounding.
 */
export function checkLines(lines: readonly LedgerLine[]): void {
  let total = 0n;
  for (const line of lines) {
    if (!Number.isSafeInteger(line.amountXaf) || line.amountXaf <= 0) throw new RangeError(`A ledger amount must be a whole number above 0, received ${line.amountXaf}`);
    total += BigInt(signedXaf(line));
  }
  if (lines.length < 2) throw new RangeError(`A ledger entry has two lines or more, received ${lines.length}`);
  if (total !== 0n) throw new RangeError(`A ledger entry's lines must sum to 0, these sum to ${total}`);
}
