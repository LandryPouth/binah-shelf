import { Prisma } from '../../generated/prisma/client.js';

/**
 * Whether `error` is PostgreSQL breaking a deadlock (40P01) or a serialization failure (40001)
 * between two transactions that crossed on the same rows: Prisma names them P2034, a raw
 * statement carries the SQLSTATE. The other transaction went through; the caller answers 409,
 * never a 500 (review 04-05, P2-2: the desk's decisions; review 04-06, P2-2: a seller's write
 * crossing a decision).
 */
export function crossedAnotherTransaction(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError || error instanceof Prisma.PrismaClientUnknownRequestError)) return false;
  if ('code' in error && error.code === 'P2034') return true;
  return /40P01|40001|deadlock detected|could not serialize/i.test(`${error.message} ${JSON.stringify((error as { meta?: unknown }).meta ?? {})}`);
}

/**
 * `work` (one whole transaction), run once more when Postgres broke a deadlock or a serialization
 * failure against it (`crossedAnotherTransaction`): it rolled back whole, the other went through,
 * and the second run sees what that one wrote. Once more, never a loop: a second crossing is the
 * caller's to answer (`orElse`, a 409), or thrown as it is. Story 05-06: the search's stock
 * summary is refreshed by triggers that lock books (and their shops) inside every stock, copy and
 * shop write, so two such writes can cross where they never did.
 */
export async function onceMoreIfCrossed<T>(work: () => Promise<T>, orElse?: () => Error): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (!crossedAnotherTransaction(error)) throw error;
  }
  try {
    return await work();
  } catch (error) {
    if (orElse && crossedAnotherTransaction(error)) throw orElse();
    throw error;
  }
}
