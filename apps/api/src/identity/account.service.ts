import { HttpStatus, Injectable, type OnModuleInit } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { ThrottlerException } from '@nestjs/throttler';
import { ApiError } from '../common/errors/api-error.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AccountEmails, credentialsChangeTime } from './account-emails.service.js';
import { afterCredentialsChange, AuthService, type SignedIn } from './auth.service.js';
import { sessionIdOf } from './identity.config.js';
import type { UserLocale } from './locale.js';
import { LoginFailures } from './login-failures.js';
import type { AccountDto, DeviceSessionDto } from './me.dto.js';
import { AccountDeletionHooks } from './public/account-deletion-hooks.js';
import { IdentityProof } from './public/identity-proof.js';
import type { SessionUser } from './public/session-user.js';
import { refreshTokenId, SessionStore } from './session.store.js';
import { TERMS_VERSION } from './terms.js';

/** What a deleted account keeps for its name: orders of later epics keep their own snapshot. */
export const DELETED_NAME = 'Compte supprimé';
/** A reserved domain (RFC 2606) that can never receive mail nor collide with a sign-up. */
export const deletedEmail = (userId: string) => `deleted-${userId}@deleted.invalid`;

const wrongPassword = () =>
  new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_CREDENTIALS', 'Mot de passe actuel incorrect.');

const sessionNotFound = () =>
  new ApiError(HttpStatus.NOT_FOUND, 'SESSION_NOT_FOUND', 'Cet appareil n’est plus connecté.');

/** How recent a Google or Facebook sign-in must be to set a first password or delete the account. */
export const REAUTH_WINDOW_MS = 10 * 60 * 1000;

const reauthRequired = () =>
  new ApiError(
    HttpStatus.FORBIDDEN,
    'REAUTH_REQUIRED',
    'Pour des raisons de sécurité, reconnectez-vous avec Google ou Facebook, puis recommencez.',
  );

const signedOut = () =>
  new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Vous devez être connecté.');

/**
 * « Mon compte » (story 02-06): the reader's own profile, password, devices and deletion.
 * Every method is keyed on the signed-in user (and the session of the request), never on
 * an id a request names.
 */
@Injectable()
export class AccountService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordHasher,
    private readonly sessions: SessionStore,
    private readonly auth: AuthService,
    private readonly failures: LoginFailures,
    private readonly emails: AccountEmails,
    private readonly deletionHooks: AccountDeletionHooks,
    private readonly identityProof: IdentityProof,
  ) {}

  /** Other modules ask the same proof of their own sensitive writes (`IdentityProof`, story 08-05). */
  onModuleInit(): void {
    this.identityProof.use(async (user, claims, current, clientIp) => {
      await this.proveIdentity(user, sessionIdOf(claims), current, clientIp);
    });
  }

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
      locale: user.locale,
    };
  }

  /** A new name, a new language (story 12-01), or both: only what is sent changes. */
  async update(userId: string, { name, locale }: { name?: string; locale?: UserLocale }): Promise<AccountDto> {
    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, deletedAt: null },
      data: { ...(name !== undefined && { name }), ...(locale !== undefined && { locale }) },
    });
    if (count !== 1) throw signedOut();
    return this.profile(userId);
  }

  /**
   * Records the current terms as accepted (story 13-03). Asked twice, the first date of this
   * version stays: it is the proof. An acceptance of a newer version is never overwritten.
   */
  async acceptTerms(userId: string): Promise<void> {
    // Raw: versions are text compared as numbers. The columns hold UTC without a zone.
    const now = new Date().toISOString();
    await this.prisma.$executeRaw`
      UPDATE "User"
      SET "termsAcceptedAt" = (${now}::timestamptz AT TIME ZONE 'UTC'), "termsVersion" = ${TERMS_VERSION},
          "updatedAt" = (${now}::timestamptz AT TIME ZONE 'UTC')
      WHERE "id" = ${userId}::uuid AND "deletedAt" IS NULL
        AND ("termsVersion" IS NULL OR "termsVersion"::int < ${Number(TERMS_VERSION)})`;
  }

  /**
   * Sets a new password. The reader proves who they are first (`proveIdentity`): the
   * current password, or for an account opened with Google or Facebook a sign-in of less
   * than 10 minutes on this very session. Every other session is revoked and earlier access
   * tokens refused (`credentialsChangedAt`, as a reset); this device keeps its session and
   * gets fresh tokens, rotated from its refresh cookie, when that cookie is the session the
   * access token names. Otherwise no session is kept: `null`, the caller clears the cookies.
   * The owner is told by email either way.
   */
  async changePassword(
    user: SessionUser,
    sid: string | undefined,
    current: string | undefined,
    next: string,
    refreshToken: string | undefined,
    clientIp: string,
    requestLocale?: UserLocale,
  ): Promise<SignedIn | null> {
    const row = await this.proveIdentity(user, sid, current, clientIp);
    const keep = await this.ownSessionOf(user.id, sid, refreshToken);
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
      // The device kept signed in proves the admin's second factor again (story 10-07).
      if (keep) await tx.session.updateMany({ where: { id: keep, userId: user.id }, data: { secondFactorAt: null } });
      // A secret set up but never confirmed may have been fetched with the old password (review 4, P1): gone.
      await tx.secondFactor.deleteMany({ where: { userId: user.id, confirmedAt: null } });
      await tx.oneTimeToken.deleteMany({ where: { userId: user.id, purpose: 'PASSWORD_RESET' } });
      return true;
    });
    if (!changed) throw wrongPassword();
    this.emails.sendPasswordChanged(row.email, requestLocale);
    if (!keep || !refreshToken) return null;
    return this.renew(refreshToken, changedAt);
  }

  /**
   * Fresh tokens for the kept session, signed after `changedAt`. `AuthService.refresh` may
   * answer from its grace window (a refresh of the same token racing the change) with a
   * pair signed before: that pair's successor is rotated once more.
   */
  private async renew(refreshToken: string, changedAt: Date): Promise<SignedIn | null> {
    // The new access token must be signed after `credentialsChangedAt`, or it is refused.
    await afterCredentialsChange(changedAt);
    try {
      let renewed = await this.auth.refresh(refreshToken);
      if (issuedAtMs(renewed.tokens.accessToken) < changedAt.getTime())
        renewed = await this.auth.refresh(renewed.tokens.refreshToken);
      return renewed;
    } catch {
      return null;
    }
  }

  /**
   * The reader at the keyboard, before a password change or a deletion: an account with a
   * password gives it (a wrong one is 400 `INVALID_CREDENTIALS` and counts as a failed
   * sign-in, five a minute per address and email); an account without one must have signed
   * in with Google or Facebook less than `REAUTH_WINDOW_MS` ago, on the session this token
   * names (403 `REAUTH_REQUIRED` otherwise, a token without `sid` included). A stolen or
   * borrowed session alone can neither set a lasting password nor delete the account.
   */
  private async proveIdentity(
    user: SessionUser,
    sid: string | undefined,
    current: string | undefined,
    clientIp: string,
  ): Promise<{ passwordHash: string | null; email: string; locale: UserLocale | null }> {
    const row = await this.prisma.user.findFirst({
      where: { id: user.id, deletedAt: null },
      select: { passwordHash: true, email: true, locale: true },
    });
    if (!row) throw signedOut();
    if (row.passwordHash === null) {
      if (!(await this.signedInRecently(user.id, sid))) throw reauthRequired();
      return row;
    }
    const attempt = this.failures.begin(LoginFailures.key(clientIp, row.email));
    if (!attempt) throw new ThrottlerException();
    if (!(await this.passwords.verify(current ?? '', row.passwordHash))) throw wrongPassword();
    this.failures.forgive(attempt);
    return row;
  }

  /** This token's session was opened (a sign-in) within `REAUTH_WINDOW_MS`, and is live. */
  private async signedInRecently(userId: string, sid: string | undefined): Promise<boolean> {
    if (!sid) return false;
    const session = await this.prisma.session.findFirst({
      where: {
        id: sid,
        userId,
        revokedAt: null,
        createdAt: { gt: new Date(Date.now() - REAUTH_WINDOW_MS) },
      },
      select: { id: true },
    });
    return session !== null;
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
    await this.prisma.$transaction([
      this.prisma.session.updateMany({
        where: { userId, revokedAt: null, id: { not: sid } },
        data: { revokedAt: new Date() },
      }),
      // A secret set up but never confirmed may have been fetched by a device just signed out (review 4, P1): gone.
      this.prisma.secondFactor.deleteMany({ where: { userId, confirmedAt: null } }),
    ]);
  }

  /**
   * Deletes the account by anonymising it, once the reader proved who they are (as for a
   * password change). Name and email replaced (the email is free for a new sign-up),
   * password, social links, emailed links and the second factor (story 10-07) removed, `deletedAt` set and every session
   * deleted (its refresh tokens with it; the guard and refresh refuse a missing session).
   * The row stays, so the orders and ledger rows of later epics keep pointing at it with
   * their own snapshots. The rows other modules keep per reader go through their
   * `AccountDeletionHooks`, in the same transaction: one failing rolls everything back. The
   * old address is told, after the commit.
   */
  async delete(
    user: SessionUser,
    sid: string | undefined,
    current: string | undefined,
    clientIp: string,
    requestLocale?: UserLocale,
  ): Promise<void> {
    const { email, locale } = await this.proveIdentity(user, sid, current, clientIp);
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      // Other modules' locks that come before any row (the payout numbers', story 08-05).
      await this.deletionHooks.lock(tx, user.id);
      const { count } = await tx.user.updateMany({
        where: { id: user.id, deletedAt: null },
        data: {
          name: DELETED_NAME,
          email: deletedEmail(user.id),
          passwordHash: null,
          emailVerifiedAt: null,
          // The acceptance goes with the account (story 13-03).
          termsAcceptedAt: null,
          termsVersion: null,
          deletedAt: now,
          credentialsChangedAt: credentialsChangeTime(now),
        },
      });
      if (count !== 1) throw signedOut();
      await tx.socialAccount.deleteMany({ where: { userId: user.id } });
      await tx.oneTimeToken.deleteMany({ where: { userId: user.id } });
      await tx.session.deleteMany({ where: { userId: user.id } });
      // The admin's second factor (story 10-07, review 1): its sealed secret and recovery codes go too.
      await tx.recoveryCode.deleteMany({ where: { userId: user.id } });
      await tx.secondFactor.deleteMany({ where: { userId: user.id } });
      // What other modules keep per reader (the shelf, …): removed in this same transaction.
      await this.deletionHooks.run(tx, user.id);
    });
    this.emails.sendAccountDeleted(email, locale, requestLocale);
  }

  /**
   * The session to keep through a password change: the one this access token names, when
   * the refresh cookie sent along is of that same live session.
   */
  private async ownSessionOf(userId: string, sid: string | undefined, refreshToken: string | undefined): Promise<string | null> {
    if (!refreshToken || !sid) return null;
    const record = await this.sessions.getRefreshToken(refreshTokenId(refreshToken));
    if (!record || record.userId !== userId || record.familyId !== sid) return null;
    if (await this.sessions.isRefreshTokenFamilyRevoked(record.familyId)) return null;
    return record.familyId;
  }
}

/** When a JWT was signed, in ms (its `iat`); 0 when unreadable. */
function issuedAtMs(jwt: string): number {
  try {
    const payload = JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString('utf8')) as { iat?: unknown };
    return typeof payload.iat === 'number' ? payload.iat * 1000 : 0;
  } catch {
    return 0;
  }
}
