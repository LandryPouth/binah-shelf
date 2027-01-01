import type { Prisma } from '../generated/prisma/client.js';
import type { DisputeOutcome, DisputeOutcomeBy } from '../generated/prisma/enums.js';
import { OPEN_STATUSES, SETTLED_FOR_GOOD } from './disputes.service.js';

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

/**
 * Whether a dispute of the order is still open (`OPEN`, `SHOP_ANSWERED` or `ESCALATED`): its money
 * stays held (epic 08's 08-13). A dispute only goes from open to settled, and the owner's decision
 * locks the dispute, not the order: a caller that also reads `outcomeOf` reads this FIRST, so a
 * decision committing between the two is seen by one of them. Read only.
 */
export async function openOn(db: Pick<Prisma.TransactionClient, 'dispute'>, orderId: string): Promise<boolean> {
  return (await db.dispute.count({ where: { orderId, status: { in: [...OPEN_STATUSES] } } })) > 0;
}

/** Whether a dispute of the order closed it to new ones: an opening then answers `DISPUTE_ALREADY_SETTLED`. Read only. */
export async function settledForGood(db: Pick<Prisma.TransactionClient, 'dispute'>, orderId: string): Promise<boolean> {
  return (await db.dispute.count({ where: { orderId, ...SETTLED_FOR_GOOD } })) > 0;
}
