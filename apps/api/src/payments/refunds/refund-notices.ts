import { Injectable, type OnModuleInit } from '@nestjs/common';
import { formatPrice } from '../../common/format.js';
import { NotificationsService } from '../../notifications/public/index.js';
import { escrowFacts } from '../../orders/public/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';

/** What the reader's WhatsApp says once their refund was sent (story 08-07): its amount and order, read at send time. */
@Injectable()
export class RefundNotices implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.notifications.render('REFUND_SENT', async (refId, language) => {
      const refund = await this.prisma.refund.findUnique({ where: { id: refId }, select: { orderId: true, status: true, amountXaf: true } });
      if (refund?.status !== 'PAID') return null;
      const order = await escrowFacts(this.prisma, refund.orderId);
      return order ? [formatPrice(language, refund.amountXaf), order.ref] : null;
    });
  }
}
