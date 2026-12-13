import { Injectable, Logger } from '@nestjs/common';
import { WhatsAppMessageSender } from '../common/phone-messages/whatsapp-message-sender.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { InboundMessage, InboundResult, StatusEvent, StatusOutcome, StatusOwner } from '../meta-webhook/public/index.js';
import { VerifiedPhones } from '../phone-verification/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OPT_OUT_REPLIES, optOutWord, previousNotificationStatuses } from './delivery-statuses.js';

/** The fake ids `DevWhatsAppMessageSender` makes (`wamid.dev-msg-…`). */
export const DEV_MESSAGE_ID_PREFIX = 'wamid.dev-msg-';

/**
 * What Meta's webhook tells the outbox (story 11-02): the statuses of the messages it sent
 * (forward only, the update's condition), and « STOP » / « ARRÊT » / « START » from a number, which
 * turn its notifications off or back on and are confirmed in the language of the account holding
 * it. Registered with `meta-webhook` by `NotificationsModule`. Nothing of the message is logged.
 */
@Injectable()
export class NotificationWebhook {
  private readonly logger = new Logger(NotificationWebhook.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sender: WhatsAppMessageSender,
    private readonly phones: VerifiedPhones,
  ) {}

  readonly statusOwner: StatusOwner = {
    owns: async (tx, wamid) => (await tx.notification.count({ where: { providerMessageId: wamid } })) > 0,
    apply: (tx, event) => this.applyStatus(tx, event),
  };

  private async applyStatus(tx: Prisma.TransactionClient, event: StatusEvent): Promise<StatusOutcome> {
    const failed = event.status === 'FAILED';
    const { count } = await tx.notification.updateMany({
      where: { providerMessageId: event.wamid, status: { in: previousNotificationStatuses(event.status) } },
      data: failed
        ? { status: 'FAILED', skipReason: 'PROVIDER_ERROR', failedCode: event.errorCode }
        : { status: event.status },
    });
    return count === 1 ? 'APPLIED' : 'NOT_FORWARD';
  }

  /**
   * The inbound handler: only the exact opt-out words count; anything else is left alone. The
   * number's last word wins by the time the person sent it, not by arrival: Meta does not keep
   * the order, and retries reorder, so a « START » sent before a « STOP » never turns it back on.
   */
  readonly onInbound = async (tx: Prisma.TransactionClient, message: InboundMessage): Promise<InboundResult> => {
    const word = optOutWord(message.text);
    if (!word) return { handled: false };
    const optedOut = word === 'STOP';
    const phoneE164 = message.fromE164;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`whatsapp-opt-out:${phoneE164}`}))`;
    const last = await tx.whatsAppOptOut.findUnique({ where: { phoneE164 }, select: { at: true } });
    if (last && last.at > message.at) return { handled: false };
    await tx.whatsAppOptOut.upsert({ where: { phoneE164 }, create: { phoneE164, optedOut, at: message.at }, update: { optedOut, at: message.at } });
    return { handled: true, afterCommit: () => this.confirm(phoneE164, word) };
  };

  /** The confirmation, a plain text within Meta's 24 h window; logged by its type only. */
  private async confirm(phoneE164: string, word: 'STOP' | 'START'): Promise<void> {
    if (!this.sender.configured) return;
    const holder = await this.phones.holderOf(phoneE164);
    const locale = holder ? (await this.prisma.user.findUnique({ where: { id: holder }, select: { locale: true } }))?.locale : null;
    const language = locale === 'en' ? 'en' : 'fr';
    try {
      await this.sender.sendText(phoneE164, OPT_OUT_REPLIES[word][language], language);
    } catch (error) {
      this.logger.warn(`WhatsApp ${word} confirmation not sent: ${error instanceof Error ? error.name : 'unknown error'}`);
    }
  }
}
