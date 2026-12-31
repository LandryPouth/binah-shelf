import type { Prisma } from '../generated/prisma/client.js';

/** The first key of the advisory lock of an account's payments (two-key form, as the cart's 701): no other `*_LOCK_CLASS` may share it. */
export const PAYING_LOCK_CLASS = 811;

/**
 * One « Payer » at a time per account, until its transaction ends (story 08-11): the account's row
 * lock is shared, so two orders paid at once would not see each other's request. Only « Payer » takes
 * it, right after the account's lock, so it closes no cycle with the job, the cancel or the deletion.
 */
export async function lockPayments(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${PAYING_LOCK_CLASS}::int, hashtext(${userId}))`;
}
