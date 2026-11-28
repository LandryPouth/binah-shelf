import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  PasswordHasher,
  type TokenPair,
  TokenService,
} from '@nestjs/authentication';
import { ThrottlerException, ThrottlerStorage } from '@nestjs/throttler';
import { Prisma } from '../generated/prisma/client.js';
import { ApiError } from '../common/errors/api-error.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toSessionUser } from './access-token.provider.js';
import type { LoginDto, RegisterDto } from './auth.dto.js';
import { deviceLabel } from './device-label.js';
import type { SessionUser } from './public/session-user.js';
import { SessionStore } from './session.store.js';

/** Five sign-in attempts a minute per email (on top of the per-client limit of every route). */
export const LOGIN_LIMIT = 5;
const LOGIN_WINDOW_MS = 60_000;

export interface SignedIn {
  user: SessionUser;
  tokens: TokenPair;
}

const invalidCredentials = () =>
  new ApiError(
    HttpStatus.UNAUTHORIZED,
    'INVALID_CREDENTIALS',
    'Email ou mot de passe incorrect.',
  );

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly sessions: SessionStore,
    @Inject(ThrottlerStorage) private readonly throttle: ThrottlerStorage,
  ) {}

  async register(
    { name, email, password }: RegisterDto,
    userAgent?: string,
  ): Promise<SignedIn> {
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
        data: { name, email, passwordHash },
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
    userAgent?: string,
  ): Promise<SignedIn> {
    await this.countAttempt(email);
    const user = await this.prisma.user.findFirst({
      where: { email, deletedAt: null },
    });
    const valid = await this.passwords.verify(password, user?.passwordHash);
    if (!user || !valid) throw invalidCredentials();
    if (user.passwordHash && this.passwords.needsRehash(user.passwordHash)) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await this.passwords.hash(password) },
      });
    }
    return this.signIn(toSessionUser(user), userAgent);
  }

  private async signIn(
    user: SessionUser,
    userAgent?: string,
  ): Promise<SignedIn> {
    const tokens = await this.tokens.issue(user.id, { method: 'password' });
    await this.sessions.labelDevice(
      tokens.refreshToken,
      deviceLabel(userAgent),
    );
    return { user, tokens };
  }

  private async countAttempt(email: string): Promise<void> {
    const key = `login:${createHash('sha256').update(email).digest('base64url')}`;
    const { isBlocked } = await this.throttle.increment(
      key,
      LOGIN_WINDOW_MS,
      LOGIN_LIMIT,
      LOGIN_WINDOW_MS,
      'login',
    );
    if (isBlocked) throw new ThrottlerException();
  }
}
