import { Module } from '@nestjs/common';
import { AuthenticationModule } from '@nestjs/authentication';
import { AccessTokenCookieProvider } from './access-token.provider.js';
import { AccountService } from './account.service.js';
import { AuthController } from './auth.controller.js';
import { AccountEmails } from './account-emails.service.js';
import { AuthService } from './auth.service.js';
import { MailModule } from '../common/mail/mail.module.js';
import { AuditModule } from '../audit/public/index.js';
import { AccountDeletionHooksModule } from './public/account-deletion-hooks.js';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  type IdentityConfig,
  readIdentityConfig,
  REFRESH_TOKEN_TTL_SECONDS,
  SESSION_ABSOLUTE_TTL,
  TOKEN_AUDIENCE,
  TOKEN_ISSUER,
} from './identity.config.js';
import { IDENTITY_CONFIG } from './identity.tokens.js';
import { LoginFailures } from './login-failures.js';
import { MeController } from './me.controller.js';
import { MailRequestLimits } from './mail-request-limits.js';
import { OneTimeTokens } from './one-time-tokens.js';
import { SessionCleanup } from './session-cleanup.service.js';
import { SessionStore } from './session.store.js';
import { SecondFactorAttempts } from './second-factor/second-factor-attempts.js';
import { readSecondFactorKey } from './second-factor/second-factor-secrets.js';
import { SecondFactorController } from './second-factor/second-factor.controller.js';
import { SecondFactorService } from './second-factor/second-factor.service.js';
import { SECOND_FACTOR_KEY } from './second-factor/second-factor.tokens.js';
import { SessionResponses } from './session-responses.js';
import { readSocialConfig, type SocialConfig } from './social/social.config.js';
import { SocialController } from './social/social.controller.js';
import { SocialAccounts } from './social/social-accounts.service.js';
import { sealCookieKey } from './social/social-cookies.js';
import { oauthProviders, SOCIAL_FETCH, type SocialFetch } from './social/social-providers.js';
import { SocialSignIn } from './social/social-sign-in.service.js';
import { SOCIAL_CONFIG, SOCIAL_COOKIE_KEY, SOCIAL_PROVIDERS_TOKEN } from './social/social.tokens.js';

/**
 * Accounts and sessions (epic 02). Other modules use only `identity/public`; the
 * guard is opt-in per route (`@UseGuards(JwtAuthGuard)`), catalog routes stay open.
 */
@Module({
  imports: [
    MailModule,
    AuditModule,
    AccountDeletionHooksModule,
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
  controllers: [AuthController, MeController, SocialController, SecondFactorController],
  providers: [
    { provide: IDENTITY_CONFIG, useFactory: () => readIdentityConfig() },
    SessionStore,
    { provide: LoginFailures, useValue: new LoginFailures() },
    AccessTokenCookieProvider,
    AuthService,
    OneTimeTokens,
    { provide: MailRequestLimits, useValue: new MailRequestLimits() },
    AccountEmails,
    SessionCleanup,
    SessionResponses,
    { provide: SOCIAL_CONFIG, useFactory: () => readSocialConfig() },
    { provide: SOCIAL_FETCH, useValue: ((input, init) => fetch(input, init)) satisfies SocialFetch },
    {
      provide: SOCIAL_PROVIDERS_TOKEN,
      useFactory: (config: SocialConfig, http: SocialFetch) => oauthProviders(config, http),
      inject: [SOCIAL_CONFIG, SOCIAL_FETCH],
    },
    {
      provide: SOCIAL_COOKIE_KEY,
      useFactory: (config: IdentityConfig) => sealCookieKey(config.accessTokenSecret),
      inject: [IDENTITY_CONFIG],
    },
    SocialAccounts,
    SocialSignIn,
    AccountService,
    // The API does not start in production without SECOND_FACTOR_KEY (story 10-07).
    { provide: SECOND_FACTOR_KEY, useFactory: () => readSecondFactorKey() },
    { provide: SecondFactorAttempts, useValue: new SecondFactorAttempts() },
    SecondFactorService,
  ],
})
export class IdentityModule {}
