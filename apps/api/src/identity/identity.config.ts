/** Everything the identity module reads from the environment, checked once at startup. */
export interface IdentityConfig {
  /** HS256 secret of the access tokens, 32 bytes or more. */
  accessTokenSecret: string;
  /** `Secure` cookies everywhere but development and tests (plain http on localhost); an unset NODE_ENV counts as production. */
  secureCookies: boolean;
}

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;
/** A device signed in longer than this signs in again, however often it is used. */
export const SESSION_ABSOLUTE_TTL = '180d';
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
  return {
    accessTokenSecret: secret,
    secureCookies: mode !== 'development' && mode !== 'test',
  };
}
