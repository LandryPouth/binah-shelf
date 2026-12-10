import type { Prisma } from '../generated/prisma/client.js';

/**
 * The first key of the cart's advisory locks (two-key form): its own space, never another lock's
 * (the shelf's is 606, the holds' 502). The second key is the hash of the reader's id.
 */
export const CART_LOCK_CLASS = 701;

/**
 * The reader's cart lock, in transaction `tx`: every write of their cart and the creation of an
 * order from it (story 07-01) take it, so two tabs ordering one cart run one after the other.
 * Taken after `lockActiveAccount` (the account deletion's order).
 */
export async function lockCart(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CART_LOCK_CLASS}::int, hashtext(${userId}))`;
}
