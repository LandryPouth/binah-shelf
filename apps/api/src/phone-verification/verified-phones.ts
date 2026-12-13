import { Injectable, Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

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
   * The number the account verified last with epic 03's code, whenever it was, or null (story
   * 11-01): where `notifications` sends the reader's WhatsApp messages. A deleted account's
   * verifications are gone with it, so it has none. Null too when another account verified that
   * number after it (a recycled or shared number, review 11-01): the messages would reach them.
   */
  async latestOf(userId: string): Promise<string | null> {
    const row = await this.prisma.phoneVerification.findFirst({
      where: { userId, verifiedAt: { not: null } },
      orderBy: { verifiedAt: 'desc' },
      select: { phoneE164: true, verifiedAt: true },
    });
    if (!row?.verifiedAt) return null;
    const takenSince = await this.prisma.phoneVerification.findFirst({
      where: { phoneE164: row.phoneE164, userId: { not: userId }, verifiedAt: { gt: row.verifiedAt } },
      select: { id: true },
    });
    return takenSince ? null : row.phoneE164;
  }

  static key({ userId, phone }: PhoneOfAccount): string {
    return `${userId} ${phone}`;
  }
}

@Module({ providers: [VerifiedPhones], exports: [VerifiedPhones] })
export class VerifiedPhonesModule {}
