/** Everything the identity module reads from the environment, checked once at startup. */
export interface IdentityConfig {
  /** HS256 secret of the access tokens, 32 bytes or more. */
  accessTokenSecret: string;
  /** `Secure` cookies everywhere but development and tests (plain http on localhost); an unset NODE_ENV counts as production. */
  secureCookies: boolean;
  /** The web origin the emailed links point to: the first of `FRONTEND_URL`. */
  webOrigin: string;
  /** Every origin of `FRONTEND_URL` (the first is `webOrigin`). */
  webOrigins: string[];
}

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;
/** A device signed in longer than this signs in again, however often it is used. */
export const SESSION_ABSOLUTE_TTL = '180d';
/**
 * A refresh token spent less than this long ago gives back the same successor instead of
 * counting as a theft: two tabs refreshing at once both stay signed in.
 */
export const REFRESH_GRACE_MS = 20_000;
/** Leeway on access-token times (`exp`, `nbf`, `iat`) for clock skew between servers. */
export const ACCESS_TOKEN_CLOCK_TOLERANCE = '30s';
/** The daily job keeps a revoked or ended session this long, then deletes it. */
export const SESSION_RETENTION_DAYS = 30;
export const TOKEN_ISSUER = 'binah-shelf';
export const TOKEN_AUDIENCE = 'web';

const MIN_SECRET_BYTES = 32;

export function readIdentityConfig(
  env: NodeJS.ProcessEnv = process.env,
): IdentityConfig {
  const secret = env.JWT_SECRET ?? '';
  if (Buffer.byteLength(secret) < MIN_SECRET_BYTES) {
    throw new Error(
      `JWT_SECRET is missing or shorter than ${MIN_SECRET_BYTES} bytes: set it in apps/api/.env (openssl rand -base64 48)`,
    );
  }
  const mode = env.NODE_ENV;
  const developmentLike = mode === 'development' || mode === 'test';
  const origins = (env.FRONTEND_URL ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const webOrigin = origins[0];
  if (!webOrigin && !developmentLike)
    throw new Error(
      'FRONTEND_URL is missing: the links sent by email (password reset, confirmation) point to it',
    );
  const origin = new URL(webOrigin || 'http://localhost:3000');
  return {
    accessTokenSecret: secret,
    // An https site always gets Secure cookies, development mode included (story 13-01 review
    // round 1: the preview runs in development mode behind https).
    secureCookies: !developmentLike || origin.protocol === 'https:',
    webOrigin: origin.origin,
    webOrigins: (origins.length ? origins : ['http://localhost:3000']).map((origin) => new URL(origin).origin),
  };
}

/**
 * The claim naming the session (the refresh-token family) an access token belongs to, as
 * OpenID's `sid`. The guard refuses a token whose session is revoked, so signing a device
 * out ends its access token at once, not after its 15 minutes; the account page marks
 * « cet appareil » with it. See story 02-06 Decisions.
 */
export const SESSION_ID_CLAIM = 'sid';

/**
 * Access tokens signed from this instant on must carry `sid`: the guard refuses one that
 * does not. Earlier tokens (issued before story 02-06 shipped) expired 15 minutes after
 * it; a refused one costs the browser a single refresh, which brings a token with `sid`.
 */
export const SID_REQUIRED_AFTER = new Date('2026-12-01T00:00:00Z');

/** The session id an access token names, when it carries one. */
export const sessionIdOf = (claims: Readonly<Record<string, unknown>> | undefined): string | undefined => {
  const sid = claims?.[SESSION_ID_CLAIM];
  return typeof sid === 'string' ? sid : undefined;
};
