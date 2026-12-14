import { Injectable } from '@nestjs/common';
import { webLink } from '../common/mail/templates.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { HandoverMode } from '../generated/prisma/enums.js';
import { type NotificationRenderer, NotificationsService, type QueuedNotification } from '../notifications/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** The reader's language of a message, as the outbox gives it to a renderer. */
type MessageLanguage = Parameters<NotificationRenderer>[1];

/** The order steps a reader is told about on WhatsApp (story 09-02): one outbox kind each. */
export type OrderTrackingKind = 'ORDER_ACCEPTED' | 'ORDER_READY' | 'ORDER_HANDED_OVER';
export const ORDER_TRACKING_KINDS: readonly OrderTrackingKind[] = ['ORDER_ACCEPTED', 'ORDER_READY', 'ORDER_HANDED_OVER'];

/** « prête à être livrée » / « prête au retrait »: the ready step in the mode's words, as the timeline says it. */
const READY_WORDS: Record<MessageLanguage, Record<HandoverMode, string>> = {
  fr: { SELLER_DELIVERY: 'prête à être livrée', CUSTOMER_PICKUP: 'prête au retrait' },
  en: { SELLER_DELIVERY: 'ready to be delivered', CUSTOMER_PICKUP: 'ready for pickup' },
};

/**
 * The reader's order tracking on WhatsApp (story 09-02), through epic 11's outbox: `queue` writes
 * the step's row in the transaction that moved the order (the caller `deliver()`s it after the
 * commit), `message` rebuilds what it says in the reader's language. The outbox decides whether it
 * goes: « Suivi de commande sur WhatsApp » off is SKIPPED, a provider failure FAILED, and neither
 * ever touches the order. A message never carries the handover code (epic 09, question 6): the
 * template says the code is in the app, and the last parameter links to the order's page.
 */
@Injectable()
export class OrderTracking {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly prisma: PrismaService,
  ) {}

  /** Registers what each step's message says (at module init). */
  register(): void {
    for (const kind of ORDER_TRACKING_KINDS) this.notifications.render(kind, (orderId, language) => this.message(kind, orderId, language));
  }

  /** The step's row for the order's buyer, in `tx`, at the transition's moment. */
  async queue(tx: Prisma.TransactionClient, orderId: string, kind: OrderTrackingKind, at: Date): Promise<QueuedNotification> {
    const { buyerId } = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { buyerId: true } });
    return this.notifications.notify(tx, { userId: buyerId, kind, ref: { type: 'Order', id: orderId }, at });
  }

  /**
   * The template's parameters: the shop's name as the order froze it, the ref, for `ORDER_READY`
   * the ready words of its mode, and the link to the order's page in the reader's language. Null
   * once the order is gone. Nothing else of the order goes out: never the code, never an address.
   */
  async message(kind: OrderTrackingKind, orderId: string, language: MessageLanguage): Promise<string[] | null> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { ref: true, mode: true, items: { take: 1, orderBy: { id: 'asc' }, select: { storeName: true } } },
    });
    if (!order) return null;
    const shop = order.items[0]?.storeName ?? '';
    const link = webLink(`/orders/${order.ref}`, language);
    return kind === 'ORDER_READY' ? [shop, order.ref, READY_WORDS[language][order.mode], link] : [shop, order.ref, link];
  }
}
