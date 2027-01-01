import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { deliverLater } from '../common/mail/deliver-later.js';
import { MailSender } from '../common/mail/mail-sender.js';
import { composeMail, recipientLocale, webLink } from '../common/mail/templates.js';
import { formatDateTime } from '../common/format.js';
import type { PayoutNumber, Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { shopContacts, shopLabels } from '../shops/public/index.js';
import { e164Of, maskedNumber } from './payout-number.js';

const SETTINGS_PATH = '/seller/settings';
const QUERY = { tab: 'payout' };

/** The masked number as an email writes it: its spaces never break across two lines. */
const written = (msisdn: string) => maskedNumber(msisdn).replaceAll(' ', '\u00a0');

/**
 * Who hears of a confirmed payout number (story 08-05): the shop owner's account by email; and for
 * a change, the number paid until then, on WhatsApp, so that whoever holds it can say « that was
 * not us » within the 72 h.
 */
@Injectable()
export class PayoutNumberNotices implements OnModuleInit {
  private readonly logger = new Logger(PayoutNumberNotices.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly mail: MailSender,
  ) {}

  onModuleInit(): void {
    this.notifications.addressTo('PAYOUT_NUMBER_CHANGING', (refId) => this.numberBefore(refId));
    this.notifications.render('PAYOUT_NUMBER_CHANGING', async (refId, language) => {
      const row = await this.prisma.payoutNumber.findUnique({ where: { id: refId }, select: { storeId: true, status: true, activeFrom: true } });
      // Cancelled meanwhile: nothing to warn about.
      if (row?.status !== 'SCHEDULED' || !row.activeFrom) return null;
      const shop = (await shopLabels(this.prisma, [row.storeId])).get(row.storeId);
      return shop ? [shop.name, formatDateTime(language, row.activeFrom), webLink(SETTINGS_PATH, language, { query: QUERY })] : null;
    });
  }

  /** In the confirmation's transaction: the outbox row. What is returned runs after the commit. */
  async confirmed(tx: Prisma.TransactionClient, row: PayoutNumber): Promise<() => void> {
    const shop = (await shopContacts(tx, [row.storeId])).get(row.storeId);
    if (!shop?.ownerId) return () => {};
    const change = row.status === 'SCHEDULED';
    const queued = change && row.replacesId ? await this.notifications.notify(tx, { userId: shop.ownerId, kind: 'PAYOUT_NUMBER_CHANGING', ref: { type: 'PayoutNumber', id: row.id } }) : null;
    const to = shop.ownerEmail;
    return () => {
      void queued?.deliver();
      if (!to) return;
      const locale = recipientLocale(shop.ownerLocale);
      deliverLater(
        this.mail,
        this.logger,
        () =>
          composeMail(to, locale, {
            key: change ? 'payoutNumberChanging' : 'payoutNumberSet',
            params: { shop: shop.name, number: written(row.msisdn), date: formatDateTime(locale, row.activeFrom!) },
            link: webLink(SETTINGS_PATH, locale, { query: QUERY }),
          }),
        'Payout number mail not sent',
        { storeSlug: shop.slug },
      );
    };
  }

  /**
   * In the block's transaction: nothing to queue (the number blocked may be the thief's, so no
   * WhatsApp goes to it). What is returned emails the owner's account after the commit; the seller's
   * pages say it for 7 days, read from the database.
   */
  async blocked(tx: Prisma.TransactionClient, row: PayoutNumber): Promise<() => void> {
    const shop = (await shopContacts(tx, [row.storeId])).get(row.storeId);
    const to = shop?.ownerEmail;
    if (!shop || !to) return () => {};
    return () => {
      const locale = recipientLocale(shop.ownerLocale);
      deliverLater(
        this.mail,
        this.logger,
        () => composeMail(to, locale, { key: 'payoutNumberBlocked', params: { shop: shop.name, number: written(row.msisdn) }, link: webLink(SETTINGS_PATH, locale, { query: QUERY }) }),
        'Payout number mail not sent',
        { storeSlug: shop.slug },
      );
    };
  }

  /** The number the change replaces, as E.164: where the warning goes. */
  private async numberBefore(refId: string): Promise<string | null> {
    const row = await this.prisma.payoutNumber.findUnique({ where: { id: refId }, select: { replaces: { select: { msisdn: true } } } });
    const msisdn = row?.replaces?.msisdn;
    return msisdn && /^6\d{8}$/.test(msisdn) ? e164Of(msisdn) : null;
  }
}
