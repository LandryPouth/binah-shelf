import type { Prisma } from '../generated/prisma/client.js';

/**
 * The provider's fee expected on the orders paid from `from` to `to`, days of Douala both included
 * (story 08-16): each order's books at the rate kept on it, half up, then summed. Compared with what
 * the owner records, never booked: MMGate also takes a fee on delivery, on our own fee and on refunds.
 */
export async function expectedProviderFeeXaf(db: Pick<Prisma.TransactionClient, '$queryRaw'>, from: string, to: string): Promise<number> {
  // `paidAt` is written in UTC: each end is midnight in Douala, turned into UTC.
  const [row] = await db.$queryRaw<{ xaf: bigint }[]>`
    SELECT COALESCE(SUM(("booksXaf"::bigint * "providerFeeBps" + 5000) / 10000), 0)::bigint AS "xaf" FROM "Order"
    WHERE "paidAt" >= (${from}::date::timestamp AT TIME ZONE 'Africa/Douala') AT TIME ZONE 'UTC'
      AND "paidAt" < ((${to}::date + 1)::timestamp AT TIME ZONE 'Africa/Douala') AT TIME ZONE 'UTC'`;
  return Number(row?.xaf ?? 0n);
}
