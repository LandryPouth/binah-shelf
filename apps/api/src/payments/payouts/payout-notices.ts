import { Injectable, type OnModuleInit } from '@nestjs/common';
import { formatPrice } from '../../common/format.js';
import { webLink } from '../../common/mail/templates.js';
import { type NotificationRenderer, NotificationsService } from '../../notifications/public/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { maskedNumber } from '../payout-number.js';

const transfers = (language: Parameters<NotificationRenderer>[1], count: number) =>
  language === 'en' ? `in ${count} ${count === 1 ? 'transfer' : 'transfers'}` : `en ${count} ${count === 1 ? 'envoi' : 'envois'}`;

/**
 * The two WhatsApp messages of a payout (story 08-06), to the shop owner's account, never to the
 * payout number: after a theft the right owner then reads where the money went. Read again at send
 * time from the payout's id; the number is masked.
 */
@Injectable()
export class PayoutNotices implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.notifications.render('PAYOUT_SENT', async (refId, language) => {
      const payout = await this.read(refId);
      if (!payout || payout.paidXaf === 0) return null;
      const parts = await this.prisma.providerOperation.count({ where: { disbursementId: payout.disbursementId, state: 'SUCCEEDED' } });
      return [formatPrice(language, payout.paidXaf), maskedNumber(payout.payoutNumber.msisdn), transfers(language, parts)];
    });
    this.notifications.render('PAYOUT_NUMBER_REFUSED', async (refId, language) => {
      const payout = await this.read(refId);
      return payout ? [maskedNumber(payout.payoutNumber.msisdn), webLink('/seller/settings', language, { query: { tab: 'payout' } })] : null;
    });
  }

  private read(id: string) {
    return this.prisma.payout.findUnique({ where: { id }, select: { paidXaf: true, disbursementId: true, payoutNumber: { select: { msisdn: true } } } });
  }
}
