import type { Prisma } from '../generated/prisma/client.js';
import type { DisputeDecidedAgainst, DisputeOutcome } from '../generated/prisma/enums.js';
import { OPEN_STATUSES } from './disputes.service.js';

/*
 * What `reputation` reads of disputes (story 18-01). Reads only.
 */

type Db = Pick<Prisma.TransactionClient, 'dispute'>;

export type DisputeVerdict = { outcome: DisputeOutcome | null; refundItemIds: string[]; decidedAgainst: DisputeDecidedAgainst | null };

/**
 * Every dispute of the order in one query, so that « still open » and « how each ended » are one
 * snapshot, whatever the owner decides meanwhile.
 */
export async function disputeVerdicts(db: Db, orderId: string): Promise<{ open: boolean; verdicts: DisputeVerdict[] }> {
  const rows = await db.dispute.findMany({ where: { orderId }, select: { status: true, outcome: true, refundItemIds: true, decidedAgainst: true } });
  return {
    open: rows.some((row) => (OPEN_STATUSES as readonly string[]).includes(row.status)),
    verdicts: rows.map(({ status: _status, ...verdict }) => verdict),
  };
}

export type LostDispute = { id: string; orderId: string; decidedAgainst: 'SHOP' | 'READER'; badFaith: boolean; decidedAt: Date };

/** The disputes the owner decided against a party since `since`, oldest first, `limit` after `after`. */
export async function decisionsAgainst(db: Db, since: Date, after: LostDispute | undefined, limit: number): Promise<LostDispute[]> {
  const rows = await db.dispute.findMany({
    where: {
      status: 'DECIDED',
      decidedAgainst: { in: ['SHOP', 'READER'] },
      decidedAt: { gte: since },
      ...(after ? { OR: [{ decidedAt: { gt: after.decidedAt } }, { decidedAt: after.decidedAt, id: { gt: after.id } }] } : {}),
    },
    orderBy: [{ decidedAt: 'asc' }, { id: 'asc' }],
    take: limit,
    select: { id: true, orderId: true, decidedAgainst: true, badFaith: true, decidedAt: true },
  });
  return rows.flatMap((row) =>
    row.decidedAt && (row.decidedAgainst === 'SHOP' || row.decidedAgainst === 'READER') ? [{ ...row, decidedAgainst: row.decidedAgainst, decidedAt: row.decidedAt }] : [],
  );
}
