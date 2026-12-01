import type { Prisma } from '../../generated/prisma/client.js';

/**
 * Whether `userId` is a live account (not deleted), read inside the caller's transaction and
 * locked against a deletion until that transaction ends. `FOR SHARE`, not `FOR KEY SHARE`: it
 * conflicts with every `UPDATE` of the row, so the guarantee holds whatever columns a deletion
 * sets (a `FOR KEY SHARE` only conflicts with an update of a uniquely indexed column, today's
 * `email` rewrite, a detail this must not lean on). Shared locks do not conflict with each
 * other, so a reader's parallel writes still run together. For a module that writes a row per
 * reader (the shelf, story 06-06): called first in its transaction, a deletion already under
 * way makes it wait, then answers `false`; a deletion that starts later waits for the write and
 * its `AccountDeletionHooks` remove that row. Taken before the module's own locks, as the
 * deletion locks the row before running its hooks, so the two never wait on each other.
 */
export async function lockActiveAccount(tx: Prisma.TransactionClient, userId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "User" WHERE id = ${userId}::uuid AND "deletedAt" IS NULL FOR SHARE`;
  return rows.length === 1;
}
