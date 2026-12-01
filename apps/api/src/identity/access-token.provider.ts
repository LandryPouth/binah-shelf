import { type ExecutionContext, Inject, Injectable } from '@nestjs/common';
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
  type IdentityConfig,
  TOKEN_AUDIENCE,
  TOKEN_ISSUER,
} from './identity.config.js';
import type { SessionUser } from './public/session-user.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Signs in a request from its `access_token` cookie (a JWT, 15 min). No cookie: the
 * next provider, or 401 where a user is required. A bad or expired token, or a
 * deleted account: 401.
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
    const sid = claims[SESSION_ID_CLAIM];
    const [user, session] = await Promise.all([
      this.prisma.user.findFirst({ where: { id, deletedAt: null } }),
      typeof sid === 'string'
        ? this.prisma.session.findUnique({
            where: { id: sid },
            select: { userId: true, revokedAt: true, expiresAt: true },
          })
        : null,
    ]);
    if (!user)
      throw new AuthenticationError('Unknown account', {
        code: 'invalid_token',
      });
    // Its session signed out (this device, « Déconnecter », another device's password
    // change) or gone: the access token ends with it (story 02-06). A token without `sid`
    // was issued before that story and lives out its 15 minutes.
    if (
      sid !== undefined &&
      (!session ||
        session.userId !== user.id ||
        session.revokedAt !== null ||
        session.expiresAt.getTime() <= Date.now())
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
    return { user: toSessionUser(user), session: claims };
  }
}

export function toSessionUser(user: {
  id: string;
  name: string;
  email: string;
  role: SessionUser['role'];
  emailVerifiedAt: Date | null;
}): SessionUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    emailVerified: user.emailVerifiedAt !== null,
  };
}
