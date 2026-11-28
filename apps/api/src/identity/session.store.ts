import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  AuthenticationStorage,
  type RefreshTokenRecord,
  type RefreshTokenStore,
} from '@nestjs/authentication';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** How `@nestjs/authentication` keys a refresh token: SHA-256, base64url. */
export function refreshTokenId(token: string): string {
  return createHash('sha256').update(token).digest('base64url');
}

/**
 * Refresh tokens in Postgres. A `Session` row is one token family (one signed-in
 * device); a `RefreshToken` row is one token of it, stored hashed. Revocation lives on
 * the session, so a successor saved after it is revoked too.
 */
@Injectable()
export class SessionStore implements RefreshTokenStore {
  constructor(
    private readonly prisma: PrismaService,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ refreshTokens: this });
  }

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const row = await this.prisma.refreshToken.findUnique({
      where: { id },
      include: { session: true },
    });
    if (!row) return undefined;
    return {
      id: row.id,
      familyId: row.sessionId,
      userId: row.session.userId,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      familyExpiresAt: row.session.expiresAt,
      ...(row.usedAt && { usedAt: row.usedAt }),
      ...(row.claims !== null && {
        claims: row.claims as Record<string, unknown>,
      }),
    };
  }

  async saveRefreshToken(record: RefreshTokenRecord): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.session.upsert({
        where: { id: record.familyId },
        create: {
          id: record.familyId,
          userId: record.userId,
          createdAt: record.createdAt,
          lastUsedAt: record.createdAt,
          expiresAt: record.familyExpiresAt,
        },
        update: { lastUsedAt: record.createdAt },
      }),
      this.prisma.refreshToken.create({
        data: {
          id: record.id,
          sessionId: record.familyId,
          createdAt: record.createdAt,
          expiresAt: record.expiresAt,
          usedAt: record.usedAt ?? null,
          claims:
            record.claims === undefined
              ? Prisma.DbNull
              : (record.claims as Prisma.InputJsonValue),
        },
      }),
      // Families past their absolute end can no longer be used: keep the table bounded.
      this.prisma.session.deleteMany({
        where: { expiresAt: { lt: record.createdAt } },
      }),
    ]);
  }

  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: at },
    });
    return count === 1;
  }

  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id: familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    const session = await this.prisma.session.findUnique({
      where: { id: familyId },
      select: { revokedAt: true },
    });
    return session?.revokedAt != null;
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Names the device a fresh sign-in started on (« Chrome · Android »), from its refresh token. */
  async labelDevice(refreshToken: string, label: string | null): Promise<void> {
    if (!label) return;
    const token = await this.prisma.refreshToken.findUnique({
      where: { id: refreshTokenId(refreshToken) },
      select: { sessionId: true },
    });
    if (token)
      await this.prisma.session.update({
        where: { id: token.sessionId },
        data: { deviceLabel: label },
      });
  }
}
