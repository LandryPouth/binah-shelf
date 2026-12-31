import { HttpStatus, Injectable } from '@nestjs/common';
import {
  PasswordHasher,
  RefreshTokenError,
  type TokenPair,
  TokenService,
} from '@nestjs/authentication';
import { ThrottlerException } from '@nestjs/throttler';
import { Prisma } from '../generated/prisma/client.js';
import { ApiError } from '../common/errors/api-error.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toSessionUser } from './access-token.provider.js';
import type { LoginDto, RegisterDto } from './auth.dto.js';
import { deviceLabel } from './device-label.js';
import { REFRESH_GRACE_MS, SESSION_ID_CLAIM } from './identity.config.js';
import { LOCALE_CLAIM, type UserLocale } from './locale.js';
import { LoginFailures } from './login-failures.js';
import type { SessionUser } from './public/session-user.js';
import { refreshTokenId, SessionStore } from './session.store.js';
import { checkAcceptance, TERMS_VERSION } from './terms.js';

/** How a session was opened, kept in its claims. */
export type SignInMethod = 'password' | 'google' | 'facebook';

export interface SignedIn {
  user: SessionUser;
  tokens: TokenPair;
}

/** Any refused refresh: unknown, spent, revoked, expired. The reader signs in again. */
export const unauthenticated = () =>
  new ApiError(
    HttpStatus.UNAUTHORIZED,
    'UNAUTHENTICATED',
    'Vous devez être connecté.',
  );

/**
 * The claims of a session's access token: its session id (story 02-06) and the account's
 * language (story 12-01), refreshed at each rotation so a change reaches the web's proxy
 * within one access token's life. No language yet: no claim.
 */
const withSessionClaims =
  (familyId: string, locale: UserLocale | null | undefined) =>
  (claims: Record<string, unknown>): Record<string, unknown> => {
    const { [LOCALE_CLAIM]: _previous, ...rest } = claims;
    return { ...rest, [SESSION_ID_CLAIM]: familyId, ...(locale ? { [LOCALE_CLAIM]: locale } : {}) };
  };

/** A rotation in flight or just done, keyed by the spent token's id. */
interface Rotation {
  sessionId: string | undefined;
  startedAt: number;
  result: Promise<SignedIn>;
}

const invalidCredentials = () =>
  new ApiError(
    HttpStatus.UNAUTHORIZED,
    'INVALID_CREDENTIALS',
    'Email ou mot de passe incorrect.',
  );

/**
 * A password reset refuses every access token signed before the next whole second
 * (`credentialsChangedAt`, rounded up). A sign-in in that same second waits for it to
 * pass (one second at most), or its own fresh token would be refused.
 */
export async function afterCredentialsChange(changedAt: Date | null): Promise<void> {
  if (!changedAt) return;
  const until = Math.min(changedAt.getTime(), Date.now() + 1_000);
  while (Date.now() < until)
    await new Promise((resolve) => setTimeout(resolve, until - Date.now()));
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly sessions: SessionStore,
    private readonly failures: LoginFailures,
  ) {}

  /**
   * Rotations of the last `REFRESH_GRACE_MS`, in this process. Two tabs sending the
   * same refresh token at once, or a retry right after, get the same successor: the
   * library alone would take the second one for a theft and sign the reader out.
   */
  private readonly rotations = new Map<string, Rotation>();

  async register(
    { name, email, password, acceptTerms, termsVersion }: RegisterDto,
    userAgent?: string,
    locale: UserLocale = 'fr',
  ): Promise<SignedIn> {
    // Story 13-03: no account without the box ticked, on the version the server serves.
    checkAcceptance({ acceptTerms, termsVersion });
    const taken = () =>
      new ApiError(
        HttpStatus.CONFLICT,
        'EMAIL_TAKEN',
        'Un compte existe déjà avec cet email.',
      );
    if (
      await this.prisma.user.findUnique({
        where: { email },
        select: { id: true },
      })
    )
      throw taken();
    const passwordHash = await this.passwords.hash(password);
    try {
      const user = await this.prisma.user.create({
        data: { name, email, passwordHash, locale, termsAcceptedAt: new Date(), termsVersion: TERMS_VERSION },
      });
      return await this.signIn(toSessionUser(user), userAgent);
    } catch (error) {
      // Two sign-ups with one email at once: the unique index decides.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw taken();
      throw error;
    }
  }

  /** Same answer, and the same hashing work, for an unknown email and a wrong password. */
  async login(
    { email, password }: LoginDto,
    clientIp: string,
    userAgent?: string,
  ): Promise<SignedIn> {
    const attempt = this.failures.begin(LoginFailures.key(clientIp, email));
    if (!attempt) throw new ThrottlerException();
    const user = await this.prisma.user.findFirst({
      where: { email, deletedAt: null },
    });
    const valid = await this.passwords.verify(password, user?.passwordHash);
    if (!user || !valid) throw invalidCredentials();
    this.failures.forgive(attempt);
    await afterCredentialsChange(user.credentialsChangedAt);
    let checked = { passwordHash: user.passwordHash, credentialsChangedAt: user.credentialsChangedAt };
    if (user.passwordHash && this.passwords.needsRehash(user.passwordHash)) {
      // Only over the hash just checked: a reset committed meanwhile keeps its password.
      const rehashed = await this.passwords.hash(password);
      const { count } = await this.prisma.user.updateMany({
        where: { id: user.id, passwordHash: user.passwordHash },
        data: { passwordHash: rehashed },
      });
      if (count === 1) checked = { ...checked, passwordHash: rehashed };
    }
    const signedIn = await this.signIn(toSessionUser(user), userAgent);
    if (!(await this.credentialsUnchanged(user.id, checked))) {
      await this.tokens.revoke(signedIn.tokens.refreshToken);
      throw invalidCredentials();
    }
    return signedIn;
  }

  /**
   * A password reset racing this sign-in: the password was checked against the row read
   * before it, the session created after its revocation. Read after the session exists,
   * under a share lock: a reset still committing (it holds the row) is waited for, and one
   * that starts later revokes this session itself. See plan.md Decisions.
   */
  private async credentialsUnchanged(
    userId: string,
    checked: { passwordHash: string | null; credentialsChangedAt: Date | null },
  ): Promise<boolean> {
    const [now] = await this.prisma.$queryRaw<
      { passwordHash: string | null; credentialsChangedAt: Date | null }[]
    >`SELECT "passwordHash", "credentialsChangedAt" FROM "User"
      WHERE id = ${userId}::uuid AND "deletedAt" IS NULL FOR SHARE`;
    return (
      !!now &&
      now.passwordHash === checked.passwordHash &&
      now.credentialsChangedAt?.getTime() === checked.credentialsChangedAt?.getTime()
    );
  }

  /**
   * Spends the refresh token for a new pair (rotation). A token already spent, past the
   * grace window, revokes its session (reuse); a token unused for 30 days, or of a
   * revoked session or a deleted account, is refused. Every refusal is a 401.
   */
  async refresh(refreshToken: string | undefined): Promise<SignedIn> {
    if (!refreshToken) throw unauthenticated();
    const id = refreshTokenId(refreshToken);
    const now = Date.now();
    this.forgetOldRotations(now);
    const recent = this.rotations.get(id);
    if (recent && now - recent.startedAt <= REFRESH_GRACE_MS)
      return this.stillLive(recent);

    // Recorded before the first await: a second request arriving meanwhile waits on it.
    const rotation: Rotation = { sessionId: undefined, startedAt: now, result: Promise.resolve(null as never) };
    rotation.result = (async () => {
      rotation.sessionId = (await this.sessions.getRefreshToken(id))?.familyId;
      return this.rotate(refreshToken);
    })();
    this.rotations.set(id, rotation);
    // A failure is not kept: a retry must be judged again, not answered from memory.
    rotation.result.catch(() => {
      if (this.rotations.get(id) === rotation) this.rotations.delete(id);
    });
    return rotation.result;
  }

  /** Signs this device out: revokes its session. Unknown or missing token: nothing, quietly. */
  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    const id = refreshTokenId(refreshToken);
    const sessionId = (await this.sessions.getRefreshToken(id))?.familyId;
    await this.tokens.revoke(refreshToken);
    // Rotations of this token (one still in flight has no session id yet) or of its
    // session. Their entries go: `stillLive` would refuse them now anyway, they only
    // take memory. And this sign-out answers after them, best effort: a refresh that
    // passed its last check just before the revocation writes its fresh cookies first.
    // The two answers travel on separate connections and another instance's rotations
    // are not in this map, so a lost race can still leave the access cookie (15 min at
    // most) and the hint behind: see plan.md Decisions.
    const racing: Promise<unknown>[] = [];
    for (const [key, rotation] of this.rotations)
      if (key === id || (sessionId && rotation.sessionId === sessionId)) {
        racing.push(rotation.result);
        this.rotations.delete(key);
      }
    if (racing.length === 0) return;
    await Promise.allSettled(racing);
  }

  /**
   * A grace-window answer, only while what the library checked still holds: its session
   * not revoked meanwhile (reuse seen elsewhere, a sign-out that missed the entry) nor past
   * its absolute end, its account not deleted. Otherwise the spent token is refused.
   */
  private async stillLive(rotation: Rotation): Promise<SignedIn> {
    const signedIn = await rotation.result;
    const successor = await this.sessions.getRefreshToken(
      refreshTokenId(signedIn.tokens.refreshToken),
    );
    if (
      !rotation.sessionId ||
      !successor ||
      successor.familyExpiresAt.getTime() <= Date.now() ||
      (await this.sessions.isRefreshTokenFamilyRevoked(rotation.sessionId)) ||
      !(await this.prisma.user.findFirst({
        where: { id: successor.userId, deletedAt: null },
        select: { id: true },
      }))
    )
      throw unauthenticated();
    return signedIn;
  }

  private async rotate(refreshToken: string): Promise<SignedIn> {
    let tokens: TokenPair;
    try {
      // A family opened before story 02-06 gets its `sid` here, at its next rotation.
      const spent = await this.sessions.getRefreshToken(refreshTokenId(refreshToken));
      const family = spent?.familyId;
      const locale = spent
        ? (await this.prisma.user.findUnique({ where: { id: spent.userId }, select: { locale: true } }))?.locale
        : undefined;
      tokens = await this.tokens.refresh(refreshToken, family ? { claims: withSessionClaims(family, locale) } : undefined);
    } catch (error) {
      if (error instanceof RefreshTokenError) throw unauthenticated();
      throw error;
    }
    const record = await this.sessions.getRefreshToken(
      refreshTokenId(tokens.refreshToken),
    );
    const user =
      record &&
      (await this.prisma.user.findFirst({
        where: { id: record.userId, deletedAt: null },
      }));
    if (!user) {
      await this.tokens.revoke(tokens.refreshToken);
      throw unauthenticated();
    }
    // Signed out (or revoked for reuse) while this rotation ran, after the library's own
    // check: the successor is already dead, and no fresh access token is handed out.
    if (await this.sessions.isRefreshTokenFamilyRevoked(record.familyId))
      throw unauthenticated();
    return { user: toSessionUser(user), tokens };
  }

  private forgetOldRotations(now: number): void {
    for (const [key, rotation] of this.rotations)
      if (now - rotation.startedAt > REFRESH_GRACE_MS) this.rotations.delete(key);
  }

  /**
   * A sign-in proven by Google or Facebook (story 02-05), for an account read just before.
   * It follows the rules of `login`: it waits out a reset made in this same second, and a
   * reset committed while the session is created revokes it (401), so no session outlives
   * a concurrent reset.
   */
  async signInWithProvider(
    user: Parameters<typeof toSessionUser>[0] & {
      passwordHash: string | null;
      credentialsChangedAt: Date | null;
    },
    method: SignInMethod,
    userAgent?: string,
  ): Promise<SignedIn> {
    await afterCredentialsChange(user.credentialsChangedAt);
    const signedIn = await this.signIn(toSessionUser(user), userAgent, method);
    if (!(await this.credentialsUnchanged(user.id, user))) {
      await this.tokens.revoke(signedIn.tokens.refreshToken);
      throw unauthenticated();
    }
    return signedIn;
  }

  private async signIn(
    user: SessionUser,
    userAgent?: string,
    method: SignInMethod = 'password',
  ): Promise<SignedIn> {
    const issued = await this.tokens.issue(user.id, { method });
    // The family id is drawn by the library inside `issue`: one rotation at once writes it
    // into the claims (`sid`), so every access token names its session (story 02-06).
    const family = (await this.sessions.getRefreshToken(refreshTokenId(issued.refreshToken)))!.familyId;
    const tokens = await this.tokens.refresh(issued.refreshToken, { claims: withSessionClaims(family, user.locale) });
    await this.sessions.labelDevice(
      tokens.refreshToken,
      deviceLabel(userAgent),
    );
    return { user, tokens };
  }
}
