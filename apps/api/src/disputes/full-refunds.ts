import type { Prisma } from '../generated/prisma/client.js';

/**
 * Which of `orderIds` a dispute refunded whole (`REFUND_ALL`, settled by the shop or decided by the
 * owner), in one read: story 18-04 marks their ratings « Remboursement accordé ». The money leaves
 * with 08-07; 08-20 adds its own refunds here. Read only.
 */
export async function fullRefundsAmong(db: Pick<Prisma.TransactionClient, 'dispute'>, orderIds: readonly string[]): Promise<Set<string>> {
  if (orderIds.length === 0) return new Set();
  const rows = await db.dispute.findMany({ where: { orderId: { in: [...orderIds] }, outcome: 'REFUND_ALL' }, select: { orderId: true } });
  return new Set(rows.map((row) => row.orderId));
}
