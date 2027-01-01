import { expect } from 'vitest';
import type { PrismaService } from '../../src/prisma/prisma.service.js';

/*
 * The ledger as the e2e files check and clean it (story 08-04). `expectLedger` works the balances out
 * again from the orders and the payments alone: it imports nothing from `ledger`, `payments` nor
 * `pricing`, so a mistake there is not repeated here. 08-13, 08-06 and 08-07 each add their term.
 */

/** The transactions about these orders: their collections, their release, and any line naming one of them. */
async function transactionsOf(db: Pick<PrismaService, 'ledgerTransaction' | 'providerOperation'>, orderIds: string[]) {
  const operations = await db.providerOperation.findMany({ where: { intent: { orderId: { in: orderIds } } }, select: { id: true } });
  return db.ledgerTransaction.findMany({
    where: {
      OR: [
        { originKind: 'COLLECTION', originId: { in: operations.map((o) => o.id) } },
        { originKind: 'ESCROW_RELEASE', originId: { in: orderIds } },
        { entries: { some: { orderId: { in: orderIds } } } },
      ],
    },
    include: { entries: true },
  });
}

/**
 * The ledger of `orderIds` is what their orders and payments say: every success booked once, held for
 * its order when it paid it, set aside otherwise, and nothing else. Answers how many successful
 * collections it checked, so a caller can see it checked some.
 */
export async function expectLedger(prisma: PrismaService, orderIds: string[]): Promise<{ successes: number }> {
  const orders = await prisma.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, storeId: true, booksXaf: true, deliveryFeeXaf: true, buyerFeeXaf: true, shopFeeXaf: true } });
  expect(orders.length, 'every order to check exists').toBe(new Set(orderIds).size);
  const collections = await prisma.providerOperation.findMany({
    where: { kind: 'COLLECT', state: 'SUCCEEDED', intent: { orderId: { in: orderIds } } },
    select: { id: true, orderOutcome: true, intent: { select: { orderId: true, amountXaf: true } } },
  });
  // Every collection has its intent; money going out has none (story 08-14, a CHECK).
  const successes = collections.map((collection) => ({ ...collection, intent: collection.intent! }));
  const escrows = await prisma.orderEscrow.findMany({ where: { orderId: { in: orderIds } } });
  const transactions = await transactionsOf(prisma, orderIds);
  const released = orders.filter((order) => escrows.some((escrow) => escrow.orderId === order.id && escrow.closedAs === 'RELEASED'));
  const storeOf = new Map(orders.map((order) => [order.id, order.storeId]));

  // Every transaction: balanced, whole, and from something that happened.
  for (const transaction of transactions) {
    const label = `${transaction.originKind} ${transaction.originId}`;
    expect(transaction.entries.reduce((sum, e) => sum + e.amountXaf, 0n), `${label} sums to 0`).toBe(0n);
    expect(transaction.entries.length, `${label} has its lines`).toBe(transaction.lineCount);
    const origins = transaction.originKind === 'COLLECTION' ? successes.map((s) => s.id) : transaction.originKind === 'ESCROW_RELEASE' ? released.map((o) => o.id) : [];
    expect(origins, `${label} has its origin`).toContain(transaction.originId);
  }

  const lines = transactions.flatMap((t) => t.entries.map((e) => ({ origin: t.originId, account: e.account as string, amount: Number(e.amountXaf), orderId: e.orderId, storeId: e.storeId })));
  const sum = (keep: (line: (typeof lines)[number]) => boolean) => lines.filter(keep).reduce((total, line) => total + line.amount, 0);

  // Every success has exactly one, for the amount asked.
  for (const success of successes) {
    const { orderId, amountXaf } = success.intent;
    expect(transactions.filter((t) => t.originKind === 'COLLECTION' && t.originId === success.id), `operation ${success.id} is booked once`).toHaveLength(1);
    const booked = lines.filter((line) => line.origin === success.id).map(({ account, amount, orderId: of, storeId }) => ({ account, amount, orderId: of, storeId }));
    const expected =
      success.orderOutcome === 'PAID'
        ? { account: 'ESCROW_HELD', amount: -amountXaf, orderId, storeId: storeOf.get(orderId)! }
        : { account: 'SUSPENSE', amount: -amountXaf, orderId, storeId: null };
    expect(booked.sort((a, b) => a.account.localeCompare(b.account)), `operation ${success.id} (${success.orderOutcome})`).toEqual(
      [{ account: 'PROVIDER_CASH', amount: amountXaf, orderId: null, storeId: null }, expected].sort((a, b) => a.account.localeCompare(b.account)),
    );
  }

  // The balances, worked out again.
  expect(sum((l) => l.account === 'PROVIDER_CASH'), 'cash = every success').toBe(successes.reduce((total, s) => total + s.intent.amountXaf, 0));
  for (const order of orders) {
    const paid = successes.filter((s) => s.intent.orderId === order.id && s.orderOutcome === 'PAID');
    const other = successes.filter((s) => s.intent.orderId === order.id && s.orderOutcome !== 'PAID');
    const open = !released.includes(order);
    expect(0 - sum((l) => l.account === 'ESCROW_HELD' && l.orderId === order.id), `held for order ${order.id}`).toBe(open ? paid.reduce((total, s) => total + s.intent.amountXaf, 0) : 0);
    expect(0 - sum((l) => l.account === 'SUSPENSE' && l.orderId === order.id), `set aside for order ${order.id}`).toBe(other.reduce((total, s) => total + s.intent.amountXaf, 0));
  }
  for (const storeId of new Set(orders.map((o) => o.storeId))) {
    const share = released.filter((o) => o.storeId === storeId).reduce((total, o) => total + o.booksXaf + o.deliveryFeeXaf - o.shopFeeXaf, 0);
    expect(0 - sum((l) => l.account === 'SHOP_AVAILABLE' && l.storeId === storeId), `available to shop ${storeId}`).toBe(share);
  }
  expect(0 - sum((l) => l.account === 'PLATFORM_REVENUE'), 'revenue = the fees of released orders').toBe(released.reduce((total, o) => total + o.buyerFeeXaf + o.shopFeeXaf, 0));
  expect(lines.filter((l) => !['PROVIDER_CASH', 'ESCROW_HELD', 'SUSPENSE', 'SHOP_AVAILABLE', 'PLATFORM_REVENUE'].includes(l.account)), 'no other account yet').toEqual([]);

  // A work-list row exactly when a payment is held.
  const paidOrders = successes.filter((s) => s.orderOutcome === 'PAID');
  expect(escrows.map((e) => `${e.orderId} ${e.storeId} ${e.operationId}`).sort(), 'one OrderEscrow per paid order').toEqual(
    paidOrders.map((s) => `${s.intent.orderId} ${storeOf.get(s.intent.orderId)} ${s.id}`).sort(),
  );
  for (const escrow of escrows.filter((e) => e.closedAt === null)) expect(escrow).toMatchObject({ refundedBooksXaf: 0, refundBookedAt: null, closedAs: null });

  return { successes: successes.length };
}

/**
 * Removes the ledger of `orderIds`, before an e2e file deletes its orders. The ledger refuses a
 * DELETE: its triggers are off for this one transaction, which only a test database's owner does
 * (nothing in `src/` may, `ledger-writes.spec.ts`). Each worker has its own database.
 */
export async function forgetLedger(prisma: PrismaService, orderIds: string[]): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('ALTER TABLE "LedgerEntry" DISABLE TRIGGER USER');
    await tx.$executeRawUnsafe('ALTER TABLE "LedgerTransaction" DISABLE TRIGGER USER');
    const ids = (await transactionsOf(tx, orderIds)).map((t) => t.id);
    await tx.orderEscrow.deleteMany({ where: { orderId: { in: orderIds } } });
    await tx.ledgerEntry.deleteMany({ where: { transactionId: { in: ids } } });
    await tx.ledgerTransaction.deleteMany({ where: { id: { in: ids } } });
    await tx.$executeRawUnsafe('ALTER TABLE "LedgerEntry" ENABLE TRIGGER USER');
    await tx.$executeRawUnsafe('ALTER TABLE "LedgerTransaction" ENABLE TRIGGER USER');
  });
}
