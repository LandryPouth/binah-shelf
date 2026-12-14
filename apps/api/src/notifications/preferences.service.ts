import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { maskPhone } from '../common/phone-messages/phone-mask.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationPreferenceKind } from '../generated/prisma/enums.js';
import { lockNumberFacts, VerifiedPhones } from '../phone-verification/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { MyNotificationsDto } from './preferences.dto.js';

/** The four switches, in the order « Ce qu'on vous envoie » shows them. */
export const PREFERENCE_KINDS: readonly NotificationPreferenceKind[] = ['ORDER_TRACKING', 'SHELF_PRICE_DROP', 'SHELF_BACK_IN_STOCK', 'REQUEST_ANSWERED'];

/**
 * « Ce qu'on vous envoie » (story 11-03): the reader's consent and switches, always the caller's
 * own (the user id comes from the session). The outbox reads them again at each send.
 */
@Injectable()
export class NotificationPreferences {
  constructor(
    private readonly prisma: PrismaService,
    private readonly phones: VerifiedPhones,
  ) {}

  async of(userId: string, now = new Date()): Promise<MyNotificationsDto> {
    const [verified, consent, rows] = await Promise.all([
      this.phones.currentOf(userId, now),
      this.prisma.notificationConsent.findUnique({ where: { userId } }),
      this.prisma.notificationPreference.findMany({ where: { userId } }),
    ]);
    const current = consent ? (await this.phones.holdingSince(userId, consent.phoneE164, consent.consentedAt)) === 'HELD' : false;
    // The number messages would go to (or the one to say yes for): its « STOP » shows either way.
    const number = consent && current ? consent.phoneE164 : verified?.phone;
    const optedOut = number ? (await this.prisma.whatsAppOptOut.count({ where: { phoneE164: number, optedOut: true } })) > 0 : false;
    const enabled = new Map(rows.map((row) => [row.kind, row.enabled]));
    return {
      phone: verified ? { phoneMasked: maskPhone(verified.phone), verifiedAt: verified.verifiedAt.toISOString() } : null,
      consent: consent ? { phoneMasked: maskPhone(consent.phoneE164), consentedAt: consent.consentedAt.toISOString(), current } : null,
      optedOut,
      kinds: PREFERENCE_KINDS.map((kind) => ({ kind, enabled: enabled.get(kind) ?? false })),
    };
  }

  /** One switch, the caller's own. */
  async set(userId: string, kind: NotificationPreferenceKind, enabled: boolean): Promise<void> {
    await this.prisma.notificationPreference.upsert({
      where: { userId_kind: { userId, kind } },
      create: { userId, kind, enabled },
      update: { enabled },
    });
  }

  /**
   * The reader says yes for the number they verified within 30 days: it replaces any earlier yes,
   * and turns the four kinds on. No such number: PHONE_NOT_VERIFIED (epic 03's code step first).
   * `shownVerifiedAt`, the number the page showed: another number verified since is PHONE_CHANGED.
   */
  async consent(userId: string, shownVerifiedAt?: string, now = new Date()): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // Review round 2: a verification of the same account or number either commits before the read
      // below (and is seen) or waits for this yes (and its hook ends it): never neither.
      await lockNumberFacts(tx, userId);
      const seen = await this.phones.currentOf(userId, now);
      if (seen) await lockNumberFacts(tx, userId, seen.phone);
      const verified = seen && (await this.phones.currentOf(userId, now));
      if (!verified) throw new ApiError(HttpStatus.CONFLICT, 'PHONE_NOT_VERIFIED', 'Confirmez votre numéro avant d’accepter les messages WhatsApp.');
      const changed = verified.phone !== seen.phone || (shownVerifiedAt !== undefined && Date.parse(shownVerifiedAt) !== verified.verifiedAt.getTime());
      if (changed) throw new ApiError(HttpStatus.CONFLICT, 'PHONE_CHANGED', 'Votre numéro a changé entre-temps : rechargez la page pour voir lequel accepter.');
      await tx.notificationConsent.upsert({
        where: { userId },
        create: { userId, phoneE164: verified.phone, consentedAt: now },
        update: { phoneE164: verified.phone, consentedAt: now },
      });
      for (const kind of PREFERENCE_KINDS)
        await tx.notificationPreference.upsert({ where: { userId_kind: { userId, kind } }, create: { userId, kind, enabled: true }, update: { enabled: true } });
    });
  }

  /**
   * A number was just verified (`PhoneVerifiedHooks`, inside the verification's transaction): the
   * account's yes for another number stops standing (a new number needs a new yes), and so does any
   * other account's yes for this number (recycled or shared: it is someone else's now). Done here,
   * once, because the verification rows that showed it are purged after 30 days (review round 1).
   */
  async supersede(tx: Prisma.TransactionClient, userId: string, phoneE164: string): Promise<void> {
    await tx.notificationConsent.deleteMany({
      where: { OR: [{ userId, phoneE164: { not: phoneE164 } }, { phoneE164, userId: { not: userId } }] },
    });
  }

  /** « Ne plus rien recevoir »: the yes goes, nothing is sent; the switches stay as they were. */
  async withdraw(userId: string): Promise<void> {
    await this.prisma.notificationConsent.deleteMany({ where: { userId } });
  }
}
