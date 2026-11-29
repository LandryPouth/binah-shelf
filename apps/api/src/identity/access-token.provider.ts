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
    const user = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
    });
    if (!user)
      throw new AuthenticationError('Unknown account', {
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
