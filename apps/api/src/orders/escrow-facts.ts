import type { Prisma } from '../generated/prisma/client.js';

/**
 * What `payments` reads of an order to hold its money (story 08-04; 08-13 adds what the release
 * reads): its shop and its total. It answers any order: never exposed as a route.
 */
export type EscrowFacts = { storeId: string; totalXaf: number };

export async function escrowFacts(db: Pick<Prisma.TransactionClient, 'order'>, orderId: string): Promise<EscrowFacts | null> {
  return db.order.findUnique({ where: { id: orderId }, select: { storeId: true, totalXaf: true } });
}
