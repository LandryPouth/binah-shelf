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
