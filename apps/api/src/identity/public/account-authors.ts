import type { Prisma } from '../../generated/prisma/client.js';

/** Who wrote a row, as another module may show it: a live account's name, or only that it was deleted. */
export type AccountAuthor = { deleted: false; name: string } | { deleted: true };

/**
 * The authors `ids` name, for a module that shows who did what (the stock history, story 05-03):
 * one read for a whole page. A deleted account (anonymised, `deletedAt` set) gives `{ deleted: true }`
 * and nothing else, so no name or email of it ever leaves `identity` (decided by the human on
 * 05/12/2026: it reads « compte supprimé »). An id with no account is absent from the map.
 */
export async function accountAuthors(db: Pick<Prisma.TransactionClient, 'user'>, ids: Iterable<string>): Promise<Map<string, AccountAuthor>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = await db.user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true, deletedAt: true } });
  return new Map(rows.map((row): [string, AccountAuthor] => [row.id, row.deletedAt ? { deleted: true } : { deleted: false, name: row.name }]));
}
