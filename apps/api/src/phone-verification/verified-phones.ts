import { Injectable, Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { VERIFIED_FOR_MS } from './code-rules.js';

/** An account and a number, as `VerifiedPhones.of` is asked about them. */
export type PhoneOfAccount = { userId: string; phone: string };

/**
 * For the guichet (story 03-04): whether each owner verified their shop's number by a WhatsApp
 * code (story 03-02), whenever it was. A deleted account's verifications are gone with it
 * (`forgetAccount`), so its number reads « not verified ». Controller-less, so `AdminModule`
 * may import it (roles-coverage.spec.ts).
 */
@Injectable()
export class VerifiedPhones {
  constructor(private readonly prisma: PrismaService) {}

  /** The pairs of `pairs` verified, as `${userId} ${phone}` keys (`VerifiedPhones.key`). */
  async of(pairs: PhoneOfAccount[]): Promise<Set<string>> {
    if (pairs.length === 0) return new Set();
    const rows = await this.prisma.phoneVerification.findMany({
      where: { verifiedAt: { not: null }, OR: pairs.map(({ userId, phone }) => ({ userId, phoneE164: phone })) },
      select: { userId: true, phoneE164: true },
      distinct: ['userId', 'phoneE164'],
    });
    return new Set(rows.map((row) => VerifiedPhones.key({ userId: row.userId, phone: row.phoneE164 })));
  }

  /**
   * The number the account verified last within 30 days, and when, or null (story 11-03: the
   * number a reader may say yes for). Null too when another account verified it after them.
   */
  async currentOf(userId: string, now = new Date()): Promise<{ phone: string; verifiedAt: Date } | null> {
    const row = await this.prisma.phoneVerification.findFirst({
      where: { userId, verifiedAt: { gt: new Date(now.getTime() - VERIFIED_FOR_MS) } },
      orderBy: { verifiedAt: 'desc' },
      select: { phoneE164: true, verifiedAt: true },
    });
    if (!row?.verifiedAt) return null;
    return (await this.takenSince(userId, row.phoneE164, row.verifiedAt)) ? null : { phone: row.phoneE164, verifiedAt: row.verifiedAt };
  }

  /**
   * Whether `phoneE164` is still the account's number since `since` (story 11-03, consent):
   * CHANGED when the account verified another number after it, TAKEN when another account verified
   * it after it, else HELD. Verifications are purged after 30 days: the durable answer is given at the
   * verification itself (`PhoneVerifiedHooks`, which drops the consents it ends); this is the second check.
   */
  async holdingSince(userId: string, phoneE164: string, since: Date): Promise<'HELD' | 'CHANGED' | 'TAKEN'> {
    const latest = await this.prisma.phoneVerification.findFirst({
      where: { userId, verifiedAt: { gt: since } },
      orderBy: { verifiedAt: 'desc' },
      select: { phoneE164: true, verifiedAt: true },
    });
    if (latest && latest.phoneE164 !== phoneE164) return 'CHANGED';
    // Verified again by the account since: taken by someone else only after that.
    return (await this.takenSince(userId, phoneE164, latest?.verifiedAt ?? since)) ? 'TAKEN' : 'HELD';
  }

  private async takenSince(userId: string, phoneE164: string, since: Date): Promise<boolean> {
    const other = await this.prisma.phoneVerification.findFirst({
      where: { phoneE164, userId: { not: userId }, verifiedAt: { gt: since } },
      select: { id: true },
    });
    return other !== null;
  }

  /**
   * The account that holds `phoneE164` now: the last one to verify it (story 11-02, the language of
   * the « STOP » reply), or null when no account did. A deleted account's verifications are gone.
   */
  async holderOf(phoneE164: string): Promise<string | null> {
    const row = await this.prisma.phoneVerification.findFirst({
      where: { phoneE164, verifiedAt: { not: null } },
      orderBy: { verifiedAt: 'desc' },
      select: { userId: true },
    });
    return row?.userId ?? null;
  }

  /** The delivery status of each code sent with one of `wamids` (the dev outbox page, story 11-02). */
  async codeStatuses(wamids: readonly string[]): Promise<Map<string, string>> {
    if (wamids.length === 0) return new Map();
    const rows = await this.prisma.phoneVerification.findMany({
      where: { providerMessageId: { in: [...wamids] } },
      select: { providerMessageId: true, deliveryStatus: true },
    });
    return new Map(rows.flatMap((row) => (row.providerMessageId && row.deliveryStatus ? [[row.providerMessageId, row.deliveryStatus] as const] : [])));
  }

  static key({ userId, phone }: PhoneOfAccount): string {
    return `${userId} ${phone}`;
  }
}

@Module({ providers: [VerifiedPhones], exports: [VerifiedPhones] })
export class VerifiedPhonesModule {}
