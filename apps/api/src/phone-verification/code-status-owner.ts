import { deliveryErrorFor } from '../common/phone-messages/whatsapp-errors.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { StatusEvent, StatusOutcome, StatusOwner } from '../meta-webhook/public/index.js';
import { previousStatusesFor } from './whatsapp-webhook/delivery-rules.js';

/** The fake ids `DevPhoneCodeSender` makes (`wamid.dev-code-…`). */
export const DEV_CODE_ID_PREFIX = 'wamid.dev-code-';

/**
 * The statuses of epic 03's codes (story 03-06), registered with the shared webhook (story
 * 11-02): a code is the message whose id it stored; it only moves forward, the update's condition.
 */
export const codeStatusOwner: StatusOwner = {
  async owns(tx: Prisma.TransactionClient, wamid: string): Promise<boolean> {
    return (await tx.phoneVerification.count({ where: { providerMessageId: wamid } })) > 0;
  },

  async apply(tx: Prisma.TransactionClient, event: StatusEvent, now: Date): Promise<StatusOutcome> {
    const { count } = await tx.phoneVerification.updateMany({
      where: { providerMessageId: event.wamid, deliveryStatus: { in: previousStatusesFor(event.status) } },
      data: {
        deliveryStatus: event.status,
        deliveryError: event.status === 'FAILED' ? deliveryErrorFor(event.errorCode ?? undefined) : null,
        deliveryUpdatedAt: now,
      },
    });
    return count === 1 ? 'APPLIED' : 'NOT_FORWARD';
  },
};
