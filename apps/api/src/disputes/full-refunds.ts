import type { Prisma } from '../generated/prisma/client.js';

/**
 * Which of `orderIds` a dispute refunded whole (`REFUND_ALL`, settled by the shop or decided by the
 * owner), in one read: story 18-04 marks their ratings « Remboursement accordé ». A part refunded
 * (`REFUND_ITEMS`) is not marked. A refund with no dispute (`OWNER`, story 08-20) is not either:
 * 08-20 adds it here. Read only.
 */
export async function fullRefundsAmong(db: Pick<Prisma.TransactionClient, 'dispute'>, orderIds: readonly string[]): Promise<Set<string>> {
  if (orderIds.length === 0) return new Set();
  const rows = await db.dispute.findMany({ where: { orderId: { in: [...orderIds] }, outcome: 'REFUND_ALL' }, select: { orderId: true } });
  return new Set(rows.map((row) => row.orderId));
}
