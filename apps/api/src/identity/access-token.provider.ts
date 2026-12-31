import { type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AuthenticationError,
  AuthenticationProvider,
  AuthenticationRegistry,
  type AuthenticationResult,
  type JwtClaims,
  JwtVerifier,
} from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service.js';
import { ACCESS_COOKIE, readCookie } from './auth-cookies.js';
import { IDENTITY_CONFIG } from './identity.tokens.js';
import {
  ACCESS_TOKEN_CLOCK_TOLERANCE,
  SESSION_ID_CLAIM,
  SID_REQUIRED_AFTER,
  sessionIdOf,
  type IdentityConfig,
  TOKEN_AUDIENCE,
  TOKEN_ISSUER,
} from './identity.config.js';
import type { SessionUser } from './public/session-user.js';
import { ALLOW_WITHOUT_TERMS_KEY, termsAccepted, termsNotAccepted } from './terms.js';
import { rememberSessionFacts } from './session-facts.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Signs in a request from its `access_token` cookie (a JWT, 15 min). No cookie: the
 * next provider, or 401 where a user is required. A bad or expired token, or a
 * deleted account: 401. An account that has not accepted the current terms (story 13-03): 403
 * `TERMS_NOT_ACCEPTED` on every route but those marked `@AllowWithoutTerms()`. Checked here, the
 * one place every signed-in route goes through, so a new route is covered without saying so.
 */
@Injectable()
export class AccessTokenCookieProvider extends AuthenticationProvider<
  SessionUser,
  JwtClaims
> {
  private readonly verifier: JwtVerifier;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(IDENTITY_CONFIG) config: IdentityConfig,
    registry: AuthenticationRegistry,
    private readonly reflector: Reflector,
  ) {
    super();
    this.verifier = new JwtVerifier({
      key: config.accessTokenSecret,
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
      clockTolerance: ACCESS_TOKEN_CLOCK_TOLERANCE,
    });
    registry.registerProvider(this);
  }

  async authenticate(
    context: ExecutionContext,
  ): Promise<AuthenticationResult<SessionUser, JwtClaims> | null> {
    const token = readCookie(this.header(context, 'cookie'), ACCESS_COOKIE);
    if (!token) return null;
    let claims: JwtClaims;
    try {
      claims = await this.verifier.verify(token);
    } catch {
      throw new AuthenticationError('Invalid access token', {
        code: 'invalid_token',
      });
    }
    const id = claims.sub;
    if (!id || !UUID.test(id))
      throw new AuthenticationError('Invalid access token', {
        code: 'invalid_token',
      });
    const sid = sessionIdOf(claims);
    // From the cut-over on, every token names its session (story 02-06); one that does
    // not, or names it with anything but a string, is not one of ours.
    // No readable `iat`: not dated before the cut-over, so not a legacy token either.
    const issuedAt = typeof claims.iat === 'number' ? claims.iat * 1000 : Number.POSITIVE_INFINITY;
    if (sid === undefined && (claims[SESSION_ID_CLAIM] !== undefined || issuedAt >= SID_REQUIRED_AFTER.getTime()))
      throw new AuthenticationError('Access token names no session', {
        code: 'invalid_token',
      });
    const user = await this.readUser(id, sid);
    if (!user)
      throw new AuthenticationError('Unknown account', {
        code: 'invalid_token',
      });
    // Its session signed out (this device, « Déconnecter », another device's password
    // change), past its absolute end or gone: the access token ends with it (story 02-06).
    if (
      sid !== undefined &&
      (user.sessionUserId !== user.id ||
        user.sessionRevokedAt !== null ||
        user.sessionExpiresAt === null ||
        user.sessionExpiresAt.getTime() <= Date.now())
    )
      throw new AuthenticationError('Session signed out', {
        code: 'invalid_token',
      });
    // Issued before a password reset (story 02-04): the reset revoked its session, and
    // the access token goes with it rather than living out its 15 minutes.
    if (
      user.credentialsChangedAt &&
      (typeof claims.iat !== 'number' ||
        claims.iat * 1000 < user.credentialsChangedAt.getTime())
    )
      throw new AuthenticationError('Access token predates a password change', {
        code: 'invalid_token',
      });
    const sessionUser = rememberSessionFacts(toSessionUser(user), {
      sessionId: sid ?? null,
      sessionExpiresAt: sid === undefined ? null : user.sessionExpiresAt,
      secondFactorAt: sid === undefined ? null : user.sessionSecondFactorAt,
    });
    if (!sessionUser.termsAccepted && !this.reflector.get<boolean>(ALLOW_WITHOUT_TERMS_KEY, context.getHandler()))
      throw termsNotAccepted();
    return { user: sessionUser, session: claims };
  }

  /**
   * The account (not deleted) and the session the token names, in one query: every request
   * carrying an access cookie runs it, so it takes one pooled connection, not two.
   */
  private async readUser(id: string, sid: string | undefined): Promise<GuardRow | undefined> {
    const [row] = await this.prisma.$queryRaw<GuardRow[]>`
      SELECT u.id, u.name, u.email, u.role::text AS role, u."emailVerifiedAt", u."credentialsChangedAt", u.locale::text AS locale, u."termsVersion",
             s."userId" AS "sessionUserId", s."revokedAt" AS "sessionRevokedAt", s."expiresAt" AS "sessionExpiresAt",
             s."secondFactorAt" AS "sessionSecondFactorAt"
      FROM "User" u
      LEFT JOIN "Session" s ON s.id = ${sid ?? null}
      WHERE u.id = ${id}::uuid AND u."deletedAt" IS NULL`;
    return row;
  }
}

interface GuardRow {
  id: string;
  name: string;
  email: string;
  role: SessionUser['role'];
  emailVerifiedAt: Date | null;
  credentialsChangedAt: Date | null;
  locale: SessionUser['locale'];
  termsVersion: string | null;
  sessionUserId: string | null;
  sessionRevokedAt: Date | null;
  sessionExpiresAt: Date | null;
  sessionSecondFactorAt: Date | null;
}

export function toSessionUser(user: {
  id: string;
  name: string;
  email: string;
  role: SessionUser['role'];
  emailVerifiedAt: Date | null;
  locale: SessionUser['locale'];
  termsVersion: string | null;
}): SessionUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    emailVerified: user.emailVerifiedAt !== null,
    locale: user.locale,
    termsAccepted: termsAccepted(user),
  };
}
