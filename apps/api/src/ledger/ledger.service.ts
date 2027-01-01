import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '../generated/prisma/client.js';
import { LedgerAccount, type LedgerOriginKind } from '../generated/prisma/enums.js';
import { checkLines, type LedgerLine, type LedgerOwner, naturalXaf, signedXaf } from './ledger-lines.js';

/** What an entry comes from: booked once, whoever asks again. */
export type LedgerOrigin = { kind: LedgerOriginKind; id: string };

type Stored = { account: LedgerAccount; amountXaf: bigint; orderId: string | null; storeId: string | null };

/** One line as a text, so two sets of lines compare whatever their order. */
const keyOf = ({ account, amountXaf, orderId, storeId }: Stored) => `${account} ${amountXaf} ${orderId?.toLowerCase() ?? '-'} ${storeId?.toLowerCase() ?? '-'}`;
const keysOf = (lines: readonly Stored[]) => lines.map(keyOf).sort().join('\n');

const stored = (line: LedgerLine): Stored => ({ account: line.account, amountXaf: BigInt(signedXaf(line)), orderId: line.orderId ?? null, storeId: line.storeId ?? null });

/** Francs as a number; a sum no number holds exactly is an error, never rounded. */
function francs(sum: bigint | null): number {
  const value = Number(sum ?? 0n);
  if (!Number.isSafeInteger(value)) throw new RangeError(`A ledger sum of ${sum} is above what a number holds exactly`);
  return value;
}

/**
 * The only writer of the ledger (story 08-04, rule A5). It adds entries; nothing changes or removes
 * one, and the database refuses whoever tries (migration 20261231230000_ledger).
 */
@Injectable()
export class Ledger {
  /**
   * Books `lines` once for `origin`, inside the caller's transaction `tx`: the entry is kept with
   * what it records, or neither is. The same origin with the same lines writes nothing and answers
   * `already`, also when the first booking was committing at the same time (this call waits for it).
   * The same origin with other lines throws. The database checks the balance again at commit; called
   * outside a transaction, its first write is refused there.
   */
  async post(tx: Prisma.TransactionClient, { origin, lines }: { origin: LedgerOrigin; lines: readonly LedgerLine[] }): Promise<'posted' | 'already'> {
    checkLines(lines);
    const id = randomUUID();
    const inserted = await tx.$executeRaw`
      INSERT INTO "LedgerTransaction" ("id", "originKind", "originId", "lineCount", "createdAt")
      VALUES (${id}::uuid, ${origin.kind}::"LedgerOriginKind", ${origin.id}::uuid, ${lines.length}::int, clock_timestamp() AT TIME ZONE 'UTC')
      ON CONFLICT ("originKind", "originId") DO NOTHING`;
    if (inserted === 0) {
      const booked = await tx.ledgerEntry.findMany({
        where: { transaction: { originKind: origin.kind, originId: origin.id } },
        select: { account: true, amountXaf: true, orderId: true, storeId: true },
      });
      if (keysOf(booked) !== keysOf(lines.map(stored))) throw new Error(`Ledger origin ${origin.kind} ${origin.id} already holds other lines`);
      return 'already';
    }
    await tx.ledgerEntry.createMany({ data: lines.map((line) => ({ transactionId: id, ...stored(line) })) });
    return 'posted';
  }
}

/**
 * The balance of `account`, on its natural side, of one order or shop when asked. A key given without
 * a value is refused: it would answer everyone's money for one. `until`: as it stood then, by the
 * time each transaction was written.
 */
export async function balanceOf(db: Pick<Prisma.TransactionClient, 'ledgerEntry'>, account: LedgerAccount, of: LedgerOwner = {}, until?: Date): Promise<number> {
  for (const [key, value] of Object.entries(of)) if (!value) throw new Error(`balanceOf: ${key} is given without a value`);
  const { _sum } = await db.ledgerEntry.aggregate({
    where: { account, ...(of.orderId ? { orderId: of.orderId } : {}), ...(of.storeId ? { storeId: of.storeId } : {}), ...(until ? { transaction: { createdAt: { lte: until } } } : {}) },
    _sum: { amountXaf: true },
  });
  return naturalXaf(account, francs(_sum.amountXaf));
}

/** What the entry of one origin booked on `account`, on its natural side; 0 when nothing was booked for it. */
export async function bookedOn(db: Pick<Prisma.TransactionClient, 'ledgerEntry'>, origin: LedgerOrigin, account: LedgerAccount): Promise<number> {
  const { _sum } = await db.ledgerEntry.aggregate({ where: { account, transaction: { originKind: origin.kind, originId: origin.id } }, _sum: { amountXaf: true } });
  return naturalXaf(account, francs(_sum.amountXaf));
}

/** The shops whose `account` is at `minXaf` or more, on its natural side: the 10:00 batch's candidates (08-06). */
export async function shopsWithAtLeast(db: Pick<Prisma.TransactionClient, 'ledgerEntry'>, account: LedgerAccount, minXaf: number): Promise<string[]> {
  const rows = await db.ledgerEntry.groupBy({ by: ['storeId'], where: { account, storeId: { not: null } }, _sum: { amountXaf: true } });
  return rows.filter((row) => naturalXaf(account, francs(row._sum.amountXaf)) >= minXaf).map((row) => row.storeId!);
}

/** One figure per account, on its natural side: the owner's view (08-09). */
export async function totals(db: Pick<Prisma.TransactionClient, 'ledgerEntry'>): Promise<Record<LedgerAccount, number>> {
  const rows = await db.ledgerEntry.groupBy({ by: ['account'], _sum: { amountXaf: true } });
  const sums = new Map(rows.map((row) => [row.account, francs(row._sum.amountXaf)]));
  return Object.fromEntries(Object.values(LedgerAccount).map((account) => [account, naturalXaf(account, sums.get(account) ?? 0)])) as Record<LedgerAccount, number>;
}
