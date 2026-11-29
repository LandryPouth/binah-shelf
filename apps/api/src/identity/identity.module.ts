import { Module } from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { AccessTokenCookieProvider } from './access-token.provider.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  readIdentityConfig,
  REFRESH_TOKEN_TTL_SECONDS,
  SESSION_ABSOLUTE_TTL,
  TOKEN_AUDIENCE,
  TOKEN_ISSUER,
} from './identity.config.js';
import { IDENTITY_CONFIG } from './identity.tokens.js';
import { LoginFailures } from './login-failures.js';
import { SessionCleanup } from './session-cleanup.service.js';
import { SessionStore } from './session.store.js';

/**
 * Accounts and sessions (epic 02). Other modules use only `identity/public`; the
 * guard is opt-in per route (`@UseGuards(JwtAuthGuard)`), catalog routes stay open.
 */
@Module({
  imports: [
    AuthenticationModule.forRootAsync({
      globalGuard: false,
      useFactory: () => ({
        accessToken: {
          key: readIdentityConfig().accessTokenSecret,
          issuer: TOKEN_ISSUER,
          audience: TOKEN_AUDIENCE,
          ttl: `${ACCESS_TOKEN_TTL_SECONDS}s`,
        },
        refreshToken: {
          ttl: `${REFRESH_TOKEN_TTL_SECONDS}s`,
          absoluteTtl: SESSION_ABSOLUTE_TTL,
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    { provide: IDENTITY_CONFIG, useFactory: () => readIdentityConfig() },
    SessionStore,
    { provide: LoginFailures, useValue: new LoginFailures() },
    AccessTokenCookieProvider,
    AuthService,
    SessionCleanup,
  ],
})
export class IdentityModule {}
