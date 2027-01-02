import { publicSignature } from '../../common/public-signature.js';
import type { Prisma } from '../../generated/prisma/client.js';

/** How a page anyone may read signs an account: `signature` null when its name cannot be published. */
export type AccountSignature = { deleted: false; signature: string | null } | { deleted: true };

/**
 * The public signatures of `ids` (story 18-04), one read for a whole page. The email is read here,
 * to tell a name taken from it, and never leaves `identity`.
 */
export async function accountSignatures(db: Pick<Prisma.TransactionClient, 'user'>, ids: Iterable<string>): Promise<Map<string, AccountSignature>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = await db.user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true, email: true, deletedAt: true } });
  return new Map(rows.map((row): [string, AccountSignature] => [row.id, row.deletedAt ? { deleted: true } : { deleted: false, signature: publicSignature(row.name, row.email) }]));
}
