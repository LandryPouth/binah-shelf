import { createHmac } from 'node:crypto';
import { isEmail } from 'class-validator';
import { NAME_MAX } from '../auth.dto.js';
import type { ProviderCredentials, SocialConfig, SocialProviderName } from './social.config.js';

/** What Binah keeps of a provider's profile, checked: never the provider's tokens. */
export interface SocialProfile {
  providerUserId: string;
  /** Lowercased and well-formed, or null (none given, or not one Binah can store). */
  email: string | null;
  /** True only when the provider vouches for the address (Google's `email_verified`). */
  emailVerified: boolean;
  /**
   * True only when the provider is the authority for that address, so it may link an
   * existing account without a link sent to the inbox: Google for `@gmail.com`, or for a
   * Workspace address whose `hd` is its domain. A verified address elsewhere may belong to
   * a former holder of it (Google keeps `email_verified` from when it was checked).
   */
  emailAuthoritative: boolean;
  name: string | null;
}

export interface OAuthProvider {
  authorizationUrl(request: { state: string; codeChallenge: string; redirectUri: string }): string;
  /** Exchanges the code (with the PKCE verifier) and reads the profile. */
  profile(callback: { code: string; codeVerifier: string; redirectUri: string }): Promise<SocialProfile>;
}

/** The HTTP boundary to the providers: `fetch` in the app, a fake in every test. */
export type SocialFetch = (input: string, init?: RequestInit) => Promise<Response>;
export const SOCIAL_FETCH = Symbol('SOCIAL_FETCH');

/** The provider refused, failed or answered something unusable. Its body is never logged. */
export class SocialProviderError extends Error {
  constructor(readonly step: 'token' | 'profile', readonly status?: number) {
    super(`Social provider ${step} step failed${status ? ` (HTTP ${status})` : ''}`);
  }
}

/** Graph API version of the Facebook calls (current on 2026-11-30, checked in Meta's docs). */
export const FACEBOOK_GRAPH_VERSION = 'v27.0';
const TIMEOUT_MS = 10_000;
const ID_MAX = 255;

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

async function getJson(fetch: SocialFetch, step: 'token' | 'profile', url: string, init: RequestInit): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new SocialProviderError(step);
  }
  if (!res.ok) throw new SocialProviderError(step, res.status);
  const body = await res.json().catch(() => {
    throw new SocialProviderError(step, res.status);
  });
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new SocialProviderError(step, res.status);
  return body as Record<string, unknown>;
}

function accessTokenOf(body: Record<string, unknown>): string {
  const token = body.access_token;
  if (typeof token !== 'string' || !token) throw new SocialProviderError('token');
  return token;
}

/** Checks the provider's profile as hostile input: an id is required, the rest is optional. */
function toProfile(raw: unknown, id: unknown, emailVerified: boolean): SocialProfile {
  const profile = readProfile(raw, id, emailVerified);
  return { ...profile, emailAuthoritative: false };
}

/**
 * Google's own consumer domains: `googlemail.com` is the same Gmail accounts under the
 * older name, so it follows the « Confirmer sauf Gmail » decision of 01/12/2026.
 */
const GMAIL_DOMAINS: readonly string[] = ['gmail.com', 'googlemail.com'];

/** Google is the authority for Gmail, and for a Workspace domain it names in `hd`. */
function googleProfile(raw: Record<string, unknown>): SocialProfile {
  const profile = readProfile(raw, raw.sub, raw.email_verified === true);
  // After the last `@`: a quoted local part may hold one (`"a@gmail.com"@x.com`).
  const domain = profile.email ? profile.email.slice(profile.email.lastIndexOf('@') + 1) : undefined;
  const hd = typeof raw.hd === 'string' ? raw.hd.trim().toLowerCase() : null;
  const emailAuthoritative =
    profile.emailVerified && domain !== undefined && (GMAIL_DOMAINS.includes(domain) || (hd !== null && hd === domain));
  return { ...profile, emailAuthoritative };
}

function readProfile(raw: unknown, id: unknown, emailVerified: boolean): Omit<SocialProfile, 'emailAuthoritative'> {
  if (typeof id !== 'string' || !id || id.length > ID_MAX) throw new SocialProviderError('profile');
  const body = asRecord(raw);
  const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const email =
    rawEmail.length <= 254 && isEmail(rawEmail, { allow_utf8_local_part: false }) ? rawEmail : null;
  // By code points: a cut never splits a surrogate pair (an emoji in a Facebook name).
  const rawName = typeof body.name === 'string' ? Array.from(body.name.trim()).slice(0, NAME_MAX).join('').trim() : '';
  return { providerUserId: id, email, emailVerified: email !== null && emailVerified, name: rawName || null };
}

function google({ clientId, clientSecret }: ProviderCredentials, fetch: SocialFetch): OAuthProvider {
  return {
    authorizationUrl({ state, codeChallenge, redirectUri }) {
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'openid email profile',
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        prompt: 'select_account',
      });
      return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
    },
    async profile({ code, codeVerifier, redirectUri }) {
      const token = accessTokenOf(
        await getJson(fetch, 'token', 'https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            code,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
            code_verifier: codeVerifier,
          }).toString(),
        }),
      );
      const body = await getJson(fetch, 'profile', 'https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { authorization: `Bearer ${token}` },
      });
      return googleProfile(body);
    },
  };
}

function facebook({ clientId, clientSecret }: ProviderCredentials, fetch: SocialFetch): OAuthProvider {
  const graph = `https://graph.facebook.com/${FACEBOOK_GRAPH_VERSION}`;
  return {
    authorizationUrl({ state, codeChallenge, redirectUri }) {
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'email,public_profile',
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
      });
      return `https://www.facebook.com/${FACEBOOK_GRAPH_VERSION}/dialog/oauth?${params.toString()}`;
    },
    async profile({ code, codeVerifier, redirectUri }) {
      const exchange = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        code,
        code_verifier: codeVerifier,
      });
      const token = accessTokenOf(await getJson(fetch, 'token', `${graph}/oauth/access_token?${exchange.toString()}`, {}));
      const proof = createHmac('sha256', clientSecret).update(token).digest('hex');
      const query = new URLSearchParams({ fields: 'id,name,email', appsecret_proof: proof });
      const body = await getJson(fetch, 'profile', `${graph}/me?${query.toString()}`, {
        headers: { authorization: `Bearer ${token}` },
      });
      // Facebook says nothing of whether the address was confirmed: never trusted to link
      // an existing account, always confirmed by Binah's own link (plan.md Decisions).
      return toProfile(body, body.id, false);
    },
  };
}

const FACTORIES: Record<SocialProviderName, (c: ProviderCredentials, f: SocialFetch) => OAuthProvider> = { google, facebook };

/** The configured providers only. */
export function oauthProviders(config: SocialConfig, fetch: SocialFetch): Partial<Record<SocialProviderName, OAuthProvider>> {
  const providers: Partial<Record<SocialProviderName, OAuthProvider>> = {};
  for (const [name, credentials] of Object.entries(config) as [SocialProviderName, ProviderCredentials][])
    providers[name] = FACTORIES[name](credentials, fetch);
  return providers;
}
