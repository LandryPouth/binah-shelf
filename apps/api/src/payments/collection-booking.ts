import type { Prisma } from '../generated/prisma/client.js';
import type { PaymentOrderOutcome } from '../generated/prisma/enums.js';
import { credit, debit, type Ledger, type LedgerLine } from '../ledger/public/index.js';
import { escrowFacts } from '../orders/public/index.js';

/** A collection the provider confirmed: the amount we asked for (its status answer gives none) and what it did to the order. */
export type Collection = { operationId: string; orderId: string; amountXaf: number; outcome: PaymentOrderOutcome; at: Date };

/**
 * Books the money of a successful collection (story 08-04), in the settlement's transaction, so a
 * payment is never confirmed without its entry. It paid its order: held for it, with the order's row
 * of the escrow's work list. It paid nothing (any other outcome): set aside, to be refunded (08-07).
 */
export async function bookCollection(tx: Prisma.TransactionClient, ledger: Ledger, { operationId, orderId, amountXaf, outcome, at }: Collection): Promise<void> {
  let kept: LedgerLine;
  if (outcome === 'PAID') {
    const order = await escrowFacts(tx, orderId);
    if (!order) throw new Error(`The paid order of operation ${operationId} does not exist`);
    await tx.orderEscrow.create({ data: { orderId, storeId: order.storeId, operationId, heldAt: at } });
    kept = credit('ESCROW_HELD', amountXaf, { orderId, storeId: order.storeId });
  } else {
    kept = credit('SUSPENSE', amountXaf, { orderId });
  }
  await ledger.post(tx, { origin: { kind: 'COLLECTION', id: operationId }, lines: [debit('PROVIDER_CASH', amountXaf), kept] });
}
