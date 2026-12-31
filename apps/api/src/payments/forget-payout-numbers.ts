import { ApiError } from '../common/errors/api-error.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ownShop } from '../shops/public/index.js';
import { IN_PROGRESS, lockStore, promoteDue } from './payout-number.js';

/**
 * Inside identity's account deletion: the numbers of the deleted owner's shop stay as money's
 * history, unnamed and masked. Nothing is on its way any more and nothing can be paid to them;
 * what the shop is still owed is the admin's to settle.
 */
export async function forgetPayoutNumbers(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  const shop = await ownShop(tx, userId).catch((error: unknown) => {
    // No shop, no number.
    if (error instanceof ApiError) return null;
    throw error;
  });
  if (!shop) return;
  await lockStore(tx, shop.id);
  await promoteDue(tx, shop.id);
  const rows = await tx.payoutNumber.findMany({ where: { storeId: shop.id }, select: { id: true, msisdn: true, status: true } });
  const now = new Date();
  for (const { id, msisdn, status } of rows) {
    await tx.payoutNumber.update({
      where: { id },
      data: {
        msisdn: `*******${msisdn.slice(-2)}`,
        holderName: null,
        decisionReason: null,
        nextHolderCheckAt: null,
        ...(IN_PROGRESS.includes(status) && { status: 'CANCELLED', cancelledAt: now }),
        ...(status === 'ACTIVE' && { status: 'REPLACED', replacedAt: now }),
      },
    });
  }
}
