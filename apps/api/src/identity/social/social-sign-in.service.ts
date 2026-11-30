import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { ApiError } from '../../common/errors/api-error.js';
import { AccountEmails } from '../account-emails.service.js';
import { AuthService, type SignedIn } from '../auth.service.js';
import type { IdentityConfig } from '../identity.config.js';
import { IDENTITY_CONFIG } from '../identity.tokens.js';
import { MailRequestLimits } from '../mail-request-limits.js';
import { isSocialProvider, type SocialConfig, type SocialProviderName } from './social.config.js';
import { SocialAccounts, type SocialMatch } from './social-accounts.service.js';
import { openSealed, safeNextPath, seal } from './social-cookies.js';
import { type OAuthProvider, SocialProviderError } from './social-providers.js';
import { SOCIAL_CONFIG, SOCIAL_COOKIE_KEY, SOCIAL_PROVIDERS_TOKEN } from './social.tokens.js';

export const STATE_TTL_MS = 10 * 60_000;
export const PENDING_TTL_MS = 30 * 60_000;
/** The callback path, under the web's same-origin rewrite: the cookies are first-party. */
export const callbackPath = (provider: SocialProviderName) => `/api/v1/auth/social/${provider}/callback`;

export const PROVIDER_LABELS: Record<SocialProviderName, string> = { google: 'Google', facebook: 'Facebook' };

/** Why a sign-in came back to `/login` (`?social=`): the web shows the French message. */
export type SocialFailure = 'cancelled' | 'failed' | 'email_exists' | 'already_linked';

/** What the `state` cookie holds between the start and the callback. */
interface StateCookie {
  p: SocialProviderName;
  /** The web origin of `redirect_uri`: the one the reader clicked on, where this cookie lives. */
  o: string;
  s: string;
  v: string;
  n: string;
}

/** A profile waiting for a confirmed address; `e` and `h` once a link was sent. */
interface PendingCookie {
  p: SocialProviderName;
  id: string;
  nm: string | null;
  n: string;
  /** The provider's address, unverified: offered on `/complete-email`, never trusted. */
  se?: string;
  e?: string;
  h?: string;
}

export type CallbackOutcome =
  | { kind: 'signedIn'; signedIn: SignedIn; next: string }
  | { kind: 'needsEmail'; pending: string; provider: SocialProviderName }
  | { kind: 'failed'; reason: SocialFailure; next: string; provider: SocialProviderName };

const sha256 = (value: string) => createHash('sha256').update(value).digest();
const randomToken = () => randomBytes(32).toString('base64url');

function sameText(a: string, b: string): boolean {
  const x = sha256(a);
  const y = sha256(b);
  return timingSafeEqual(x, y);
}

const notFound = () => new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Ce service de connexion n’est pas proposé.');
const pendingInvalid = () =>
  new ApiError(HttpStatus.BAD_REQUEST, 'SOCIAL_LINK_INVALID', 'Ce lien n’est plus valable. Recommencez la connexion.');

/**
 * Sign in with Google or Facebook (story 02-05), the server flow: the reader leaves for
 * the provider with a random `state` and a PKCE challenge, both kept in a sealed httpOnly
 * cookie; the callback checks them, exchanges the code, then `SocialAccounts` finds,
 * links or creates the account. No provider script on the page, no provider token kept.
 */
@Injectable()
export class SocialSignIn {
  private readonly logger = new Logger(SocialSignIn.name);

  constructor(
    @Inject(SOCIAL_CONFIG) private readonly config: SocialConfig,
    @Inject(SOCIAL_PROVIDERS_TOKEN) private readonly providers: Partial<Record<SocialProviderName, OAuthProvider>>,
    @Inject(SOCIAL_COOKIE_KEY) private readonly key: Buffer,
    @Inject(IDENTITY_CONFIG) private readonly identity: IdentityConfig,
    private readonly accounts: SocialAccounts,
    private readonly auth: AuthService,
    private readonly emails: AccountEmails,
    private readonly limits: MailRequestLimits,
  ) {}

  /** The configured providers, in display order. */
  configured(): SocialProviderName[] {
    return (['google', 'facebook'] as const).filter((p) => this.config[p] && this.providers[p]);
  }

  /**
   * Where to send the reader, and the sealed `state` cookie. 404 for an unconfigured
   * provider. `forwardedHost` is the host the browser used (the web's rewrite sets
   * `x-forwarded-host`): the provider must come back to that origin, where the cookie is.
   * Only an origin of `FRONTEND_URL` is used; anything else falls back to the first.
   */
  start(provider: string, next: unknown, forwardedHost?: string): { url: string; stateCookie: string } {
    const client = this.client(provider);
    const verifier = randomToken();
    const state: StateCookie = {
      p: provider as SocialProviderName,
      o: this.originFor(forwardedHost),
      s: randomToken(),
      v: verifier,
      n: safeNextPath(next),
    };
    const url = client.authorizationUrl({
      state: state.s,
      codeChallenge: createHash('sha256').update(verifier).digest('base64url'),
      redirectUri: this.redirectUri(state.p, state.o),
    });
    return { url, stateCookie: seal(this.key, state, STATE_TTL_MS) };
  }

  /**
   * The provider sent the reader back. Never throws past a 404: every failure, an
   * unexpected one included (database down), is an outcome that lands on `/login`.
   */
  async callback(
    provider: string,
    query: { state?: unknown; code?: unknown; error?: unknown },
    stateCookie: string | undefined,
    userAgent?: string,
  ): Promise<CallbackOutcome> {
    const client = this.client(provider);
    const name = provider as SocialProviderName;
    const state = openSealed<StateCookie>(this.key, stateCookie);
    const fail = (reason: SocialFailure): CallbackOutcome => ({ kind: 'failed', reason, next: state?.n ?? '/', provider: name });
    if (!state || state.p !== name || typeof query.state !== 'string' || !sameText(query.state, state.s)) return fail('failed');
    if (query.error !== undefined) return fail(query.error === 'access_denied' ? 'cancelled' : 'failed');
    if (typeof query.code !== 'string' || !query.code || query.code.length > 2048) return fail('failed');
    const code = query.code;

    try {
      const profile = await client.profile({ code, codeVerifier: state.v, redirectUri: this.redirectUri(name, state.o) });
      const match = await this.accounts.match(name, profile);
      if (match.kind === 'needsEmail') {
        const pending: PendingCookie = {
          p: name,
          id: profile.providerUserId,
          nm: profile.name,
          n: state.n,
          ...(profile.email && { se: profile.email }),
        };
        return { kind: 'needsEmail', pending: seal(this.key, pending, PENDING_TTL_MS), provider: name };
      }
      const signedIn = await this.signIn(match, name, userAgent);
      if ('reason' in signedIn) return fail(signedIn.reason);
      return { kind: 'signedIn', signedIn, next: state.n };
    } catch (error) {
      if (error instanceof SocialProviderError)
        this.logger.warn('Social sign-in refused by the provider', { provider: name, step: error.step, status: error.status });
      // Type and frames only (the logger's rule): never a provider body or an address.
      else this.logger.error(error);
      return fail('failed');
    }
  }

  /** What `/complete-email` may show of this browser's waiting sign-in: the provider, its unverified address. */
  pending(pendingCookie: string | undefined): { provider: SocialProviderName; email: string | null } | null {
    const pending = openSealed<PendingCookie>(this.key, pendingCookie);
    if (!pending || !isSocialProvider(pending.p)) return null;
    return { provider: pending.p, email: pending.e ?? pending.se ?? null };
  }

  /**
   * The reader typed an address for a profile without a trusted one: a link goes to it
   * (counted like « mot de passe oublié »), and this browser's pending cookie now holds
   * the address and the link's hash. Returns that cookie.
   */
  requestEmail(pendingCookie: string | undefined, email: string, clientIp: string): string {
    const pending = openSealed<PendingCookie>(this.key, pendingCookie);
    if (!pending || !isSocialProvider(pending.p)) throw pendingInvalid();
    if (!this.limits.allow(email, clientIp)) throw new ThrottlerException();
    const token = randomToken();
    this.emails.sendSocialLink(email, token, PROVIDER_LABELS[pending.p]);
    const updated: PendingCookie = { ...pending, e: email, h: sha256(token).toString('base64url') };
    return seal(this.key, updated, PENDING_TTL_MS);
  }

  /** The link was followed in the browser that asked: the address is proven, sign in. */
  async confirmEmail(
    pendingCookie: string | undefined,
    token: string,
    userAgent?: string,
  ): Promise<{ signedIn: SignedIn; next: string }> {
    const pending = openSealed<PendingCookie>(this.key, pendingCookie);
    if (!pending?.e || !pending.h || !isSocialProvider(pending.p) || !this.providers[pending.p]) throw pendingInvalid();
    const given = sha256(token);
    const expected = Buffer.from(pending.h, 'base64url');
    if (expected.length !== given.length || !timingSafeEqual(given, expected)) throw pendingInvalid();
    const match = await this.accounts.match(pending.p, {
      providerUserId: pending.id,
      email: pending.e,
      emailVerified: true,
      name: pending.nm,
    });
    const signedIn = await this.signIn(match, pending.p, userAgent);
    if ('reason' in signedIn) {
      if (signedIn.reason === 'already_linked')
        throw new ApiError(
          HttpStatus.CONFLICT,
          'SOCIAL_ALREADY_LINKED',
          `Ce compte Binah Shelf est déjà relié à un autre compte ${PROVIDER_LABELS[pending.p]}.`,
        );
      throw pendingInvalid();
    }
    return { signedIn, next: pending.n };
  }

  private async signIn(
    match: SocialMatch,
    provider: SocialProviderName,
    userAgent?: string,
  ): Promise<SignedIn | { reason: SocialFailure }> {
    switch (match.kind) {
      case 'user':
        try {
          const signedIn = await this.auth.signInWithProvider(match.user, provider, userAgent);
          // The owner is told, by the address now proven: their password no longer opens the account.
          if (match.passwordCleared) this.emails.sendPasswordRemoved(match.user.email, PROVIDER_LABELS[provider]);
          return signedIn;
        } catch (error) {
          // A password reset committed meanwhile: that session is already revoked.
          if (error instanceof ApiError && error.getStatus() === HttpStatus.UNAUTHORIZED) return { reason: 'failed' };
          throw error;
        }
      case 'emailExists':
        return { reason: 'email_exists' };
      case 'alreadyLinked':
        return { reason: 'already_linked' };
      default:
        return { reason: 'failed' };
    }
  }

  private client(provider: string): OAuthProvider {
    const client = isSocialProvider(provider) ? this.providers[provider] : undefined;
    if (!client) throw notFound();
    return client;
  }

  private originFor(forwardedHost: string | undefined): string {
    const host = forwardedHost?.trim().toLowerCase();
    return (host && this.identity.webOrigins.find((origin) => new URL(origin).host === host)) || this.identity.webOrigin;
  }

  private redirectUri(provider: SocialProviderName, origin: string): string {
    // An origin of FRONTEND_URL only, even from a sealed cookie sealed by an older config.
    const base = this.identity.webOrigins.includes(origin) ? origin : this.identity.webOrigin;
    return new URL(callbackPath(provider), base).toString();
  }
}
