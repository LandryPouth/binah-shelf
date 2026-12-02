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

  static key({ userId, phone }: PhoneOfAccount): string {
    return `${userId} ${phone}`;
  }
}

@Module({ providers: [VerifiedPhones], exports: [VerifiedPhones] })
export class VerifiedPhonesModule {}
