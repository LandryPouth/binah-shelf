import type { Prisma } from '../generated/prisma/client.js';

/**
 * The database's clock, now (not the transaction's start: this one may have queued behind another).
 * In UTC as every column is written, whatever the session's time zone.
 */
export async function databaseNow(tx: Prisma.TransactionClient): Promise<Date> {
  const [row] = await tx.$queryRaw<{ now: Date }[]>`SELECT clock_timestamp() AT TIME ZONE 'UTC' AS "now"`;
  if (!row) throw new Error('The database did not say the time');
  return row.now;
}
