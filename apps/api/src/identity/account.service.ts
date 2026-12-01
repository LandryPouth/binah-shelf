import { HttpStatus, Injectable } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { ThrottlerException } from '@nestjs/throttler';
import { ApiError } from '../common/errors/api-error.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { credentialsChangeTime } from './account-emails.service.js';
import { afterCredentialsChange, AuthService, type SignedIn } from './auth.service.js';
import { LoginFailures } from './login-failures.js';
import type { AccountDto, DeviceSessionDto } from './me.dto.js';
import type { SessionUser } from './public/session-user.js';
import { refreshTokenId, SessionStore } from './session.store.js';

/** What a deleted account keeps for its name: orders of later epics keep their own snapshot. */
export const DELETED_NAME = 'Compte supprimé';
/** A reserved domain (RFC 2606) that can never receive mail nor collide with a sign-up. */
export const deletedEmail = (userId: string) => `deleted-${userId}@deleted.invalid`;

const wrongPassword = () =>
  new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_CREDENTIALS', 'Mot de passe actuel incorrect.');

const sessionNotFound = () =>
  new ApiError(HttpStatus.NOT_FOUND, 'SESSION_NOT_FOUND', 'Cet appareil n’est plus connecté.');

const signedOut = () =>
  new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Vous devez être connecté.');

/**
 * « Mon compte » (story 02-06): the reader's own profile, password, devices and deletion.
 * Every method is keyed on the signed-in user (and the session of the request), never on
 * an id a request names.
 */
@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordHasher,
    private readonly sessions: SessionStore,
    private readonly auth: AuthService,
    private readonly failures: LoginFailures,
  ) {}

  async profile(userId: string): Promise<AccountDto> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
      include: { socialAccounts: { select: { provider: true }, orderBy: { provider: 'asc' } } },
    });
    if (!user) throw signedOut();
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerifiedAt !== null,
      hasPassword: user.passwordHash !== null,
      providers: user.socialAccounts.map((account) => account.provider),
      memberSince: user.createdAt.toISOString(),
    };
  }

  async rename(userId: string, name: string): Promise<AccountDto> {
    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, deletedAt: null },
      data: { name },
    });
    if (count !== 1) throw signedOut();
    return this.profile(userId);
  }

  /**
   * Sets a new password: checked against the current one, or the first one of an account
   * opened with Google or Facebook. Every other session is revoked and earlier access
   * tokens refused (`credentialsChangedAt`, as a reset); this device keeps its session and
   * gets fresh tokens, rotated from its refresh cookie. Without that cookie (or one of
   * another account) no session is kept: `null`, the caller clears the cookies.
   *
   * Wrong current passwords count as failed sign-ins (five a minute per address and email).
   */
  async changePassword(
    user: SessionUser,
    current: string | undefined,
    next: string,
    refreshToken: string | undefined,
    clientIp: string,
  ): Promise<SignedIn | null> {
    const attempt = this.failures.begin(LoginFailures.key(clientIp, user.email));
    if (!attempt) throw new ThrottlerException();
    const row = await this.prisma.user.findFirst({
      where: { id: user.id, deletedAt: null },
      select: { passwordHash: true },
    });
    if (!row) throw signedOut();
    if (row.passwordHash !== null && !(await this.passwords.verify(current ?? '', row.passwordHash)))
      throw wrongPassword();
    this.failures.forgive(attempt);

    const keep = await this.ownSessionOf(user.id, refreshToken);
    const passwordHash = await this.passwords.hash(next);
    const now = new Date();
    const changedAt = credentialsChangeTime(now);
    const changed = await this.prisma.$transaction(async (tx) => {
      // Only over the hash just checked: a reset or another change committed meanwhile wins.
      const { count } = await tx.user.updateMany({
        where: { id: user.id, deletedAt: null, passwordHash: row.passwordHash },
        data: { passwordHash, credentialsChangedAt: changedAt },
      });
      if (count !== 1) return false;
      await tx.session.updateMany({
        where: { userId: user.id, revokedAt: null, ...(keep && { id: { not: keep } }) },
        data: { revokedAt: now },
      });
      await tx.oneTimeToken.deleteMany({ where: { userId: user.id, purpose: 'PASSWORD_RESET' } });
      return true;
    });
    if (!changed) throw wrongPassword();
    if (!keep || !refreshToken) return null;
    // The new access token must be signed after `credentialsChangedAt`, or it is refused.
    await afterCredentialsChange(changedAt);
    try {
      return await this.auth.refresh(refreshToken);
    } catch {
      return null;
    }
  }

  /** The reader's live sessions, the most recently used first; `sid` marks this device. */
  async devices(userId: string, sid: string | undefined): Promise<DeviceSessionDto[]> {
    const now = new Date();
    const rows = await this.prisma.session.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: now },
        // Unused for 30 days, its last refresh token expired: that device is signed out.
        refreshTokens: { some: { usedAt: null, expiresAt: { gt: now } } },
      },
      orderBy: { lastUsedAt: 'desc' },
      select: { id: true, deviceLabel: true, lastUsedAt: true, createdAt: true },
    });
    return rows.map((row) => ({
      id: row.id,
      device: row.deviceLabel,
      lastUsedAt: row.lastUsedAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
      current: row.id === sid,
    }));
  }

  /** Signs one of the reader's devices out; 404 for a session that is not theirs or not live. */
  async signOutDevice(userId: string, sessionId: string): Promise<void> {
    const { count } = await this.prisma.session.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count !== 1) throw sessionNotFound();
  }

  /** « Déconnecter les autres »: every session but this one. */
  async signOutOthers(userId: string, sid: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null, id: { not: sid } },
      data: { revokedAt: new Date() },
    });
  }

  /**
   * Deletes the account by anonymising it: name and email replaced (the email is free for
   * a new sign-up), password, social links and emailed links removed, `deletedAt` set and
   * every session revoked. The row stays, so the orders and ledger rows of later epics
   * keep pointing at it with their own snapshots.
   */
  async delete(userId: string): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.user.updateMany({
        where: { id: userId, deletedAt: null },
        data: {
          name: DELETED_NAME,
          email: deletedEmail(userId),
          passwordHash: null,
          emailVerifiedAt: null,
          deletedAt: now,
          credentialsChangedAt: credentialsChangeTime(now),
        },
      });
      if (count !== 1) throw signedOut();
      await tx.socialAccount.deleteMany({ where: { userId } });
      await tx.oneTimeToken.deleteMany({ where: { userId } });
      await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
    });
  }

  /** The live session a refresh cookie belongs to, when it is this user's. */
  private async ownSessionOf(userId: string, refreshToken: string | undefined): Promise<string | null> {
    if (!refreshToken) return null;
    const record = await this.sessions.getRefreshToken(refreshTokenId(refreshToken));
    if (!record || record.userId !== userId) return null;
    if (await this.sessions.isRefreshTokenFamilyRevoked(record.familyId)) return null;
    return record.familyId;
  }
}
