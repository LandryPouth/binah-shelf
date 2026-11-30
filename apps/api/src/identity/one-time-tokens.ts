import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { OneTimeTokenPurpose } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** How long each link stays valid (spec of story 02-04). */
export const ONE_TIME_TOKEN_TTL_MS: Record<OneTimeTokenPurpose, number> = {
  PASSWORD_RESET: 30 * 60_000,
  EMAIL_CONFIRMATION: 48 * 3600_000,
};

/** SHA-256, hex: what is stored and looked up. The token itself is never written anywhere. */
export function hashOneTimeToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** A transaction client or the service itself: `consume` runs inside the caller's transaction. */
type Db = Pick<PrismaService, 'oneTimeToken'>;

/**
 * The tokens of the links sent by email: 32 random bytes (base64url, 43 characters),
 * stored hashed, single use, valid `ONE_TIME_TOKEN_TTL_MS`. Issuing one deletes the
 * user's earlier ones of the same purpose, so only the latest link works.
 */
@Injectable()
export class OneTimeTokens {
  constructor(private readonly prisma: PrismaService) {}

  async issue(userId: string, purpose: OneTimeTokenPurpose, now = new Date()): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.prisma.$transaction([
      this.prisma.oneTimeToken.deleteMany({ where: { userId, purpose } }),
      // Spent or expired tokens of anyone: the table stays bounded.
      this.prisma.oneTimeToken.deleteMany({
        where: { OR: [{ expiresAt: { lt: now } }, { usedAt: { not: null } }] },
      }),
      this.prisma.oneTimeToken.create({
        data: {
          userId,
          purpose,
          hash: hashOneTimeToken(token),
          createdAt: now,
          expiresAt: new Date(now.getTime() + ONE_TIME_TOKEN_TTL_MS[purpose]),
        },
      }),
    ]);
    return token;
  }

  /**
   * Spends `token` if it is a live token of `purpose`: unused and not expired. Returns
   * its user id, or null. The update is conditional, so two requests racing with one
   * token cannot both win.
   */
  async consume(
    token: string,
    purpose: OneTimeTokenPurpose,
    db: Db = this.prisma,
    now = new Date(),
  ): Promise<string | null> {
    const hash = hashOneTimeToken(token);
    const { count } = await db.oneTimeToken.updateMany({
      where: { hash, purpose, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (count !== 1) return null;
    const row = await db.oneTimeToken.findUnique({ where: { hash }, select: { userId: true } });
    return row?.userId ?? null;
  }
}
