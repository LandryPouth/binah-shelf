import type { Prisma } from '../generated/prisma/client.js';
import type { DisputeOutcome, DisputeOutcomeBy } from '../generated/prisma/enums.js';

export type DisputeOutcomeOf = { disputeId: string; outcome: DisputeOutcome; refundItemIds: string[]; outcomeBy: DisputeOutcomeBy; resolvedAt: Date };

/**
 * The settled outcomes of an order's disputes, oldest first (epic 08's 08-07 executes a refund from
 * them; nothing here moves money). Read only.
 */
export async function outcomeOf(db: Pick<Prisma.TransactionClient, 'dispute'>, orderId: string): Promise<DisputeOutcomeOf[]> {
  const rows = await db.dispute.findMany({
    where: { orderId, outcome: { not: null } },
    orderBy: [{ resolvedAt: 'asc' }, { id: 'asc' }],
    select: { id: true, outcome: true, refundItemIds: true, outcomeBy: true, resolvedAt: true },
  });
  return rows.flatMap((row) =>
    row.outcome && row.outcomeBy && row.resolvedAt ? [{ disputeId: row.id, outcome: row.outcome, refundItemIds: row.refundItemIds, outcomeBy: row.outcomeBy, resolvedAt: row.resolvedAt }] : [],
  );
}
