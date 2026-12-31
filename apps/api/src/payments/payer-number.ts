import { Prisma } from '../generated/prisma/client.js';
import { settledOrderWhere } from '../orders/public/index.js';
import { OPEN_OPERATION_STATES } from './payment-state.js';

/*
 * The paying number of a deleted account (story 08-01, epic 08's boundaries). A payment is a money
 * record and stays; its number, maybe a relative's, stays in clear only while money may still have to
 * go back to it, then keeps its last two digits.
 */

/** How long a paid order's number is kept after the handover: well past the dispute window (24 h). */
export const PAID_NUMBER_KEPT_MS = 30 * 24 * 3_600_000;
/** Numbers masked per call: the job calls again 5 s later. */
const BATCH = 100;

/**
 * Nothing open or owed: every try is final; no money received for an order it did not pay; and a paid
 * order was handed over long enough ago and never disputed. Story 08-07 adds its refunds here.
 */
function closedWhere(now: Date): Prisma.PaymentIntentWhereInput {
  return {
    operations: {
      none: { OR: [{ state: { in: [...OPEN_OPERATION_STATES, 'REQUIRES_REVIEW'] } }, { state: 'SUCCEEDED', orderOutcome: { not: 'PAID' } }] },
    },
    OR: [{ operations: { none: { state: 'SUCCEEDED' } } }, { order: settledOrderWhere(new Date(now.getTime() - PAID_NUMBER_KEPT_MS)) }],
  };
}

type Db = Pick<Prisma.TransactionClient, 'paymentIntent' | '$executeRaw'>;

/** Masks the numbers of deleted accounts no longer needed (`buyerId`: this account's only). */
export async function maskClosedNumbers(db: Db, now: Date, buyerId?: string): Promise<void> {
  const due = await db.paymentIntent.findMany({
    where: { purpose: 'COLLECTION', payerDeletedAt: { not: null }, msisdn: { not: { startsWith: '*' } }, ...(buyerId ? { order: { buyerId } } : {}), AND: closedWhere(now) },
    select: { id: true },
    ...(buyerId ? {} : { take: BATCH }),
  });
  if (due.length === 0) return;
  await db.$executeRaw`
    UPDATE "PaymentIntent" SET "msisdn" = '*******' || right("msisdn", 2), "updatedAt" = ${now}
    WHERE "id" IN (${Prisma.join(due.map(({ id }) => Prisma.sql`${id}::uuid`))}) AND "msisdn" !~ '^[*]'`;
}

/** Inside identity's account deletion (`AccountDeletionHooks`): the rows stay, the numbers go now or, by the job, as soon as they may. */
export async function forgetPayer(tx: Prisma.TransactionClient, userId: string, now: Date = new Date()): Promise<void> {
  await tx.paymentIntent.updateMany({ where: { purpose: 'COLLECTION', order: { buyerId: userId }, payerDeletedAt: null }, data: { payerDeletedAt: now } });
  await maskClosedNumbers(tx, now, userId);
}
