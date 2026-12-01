/** `SocialConfig`, read from the environment at startup. */
export const SOCIAL_CONFIG = Symbol('SOCIAL_CONFIG');
/** The configured `OAuthProvider`s; tests replace their HTTP with a fake `SOCIAL_FETCH`. */
export const SOCIAL_PROVIDERS_TOKEN = Symbol('SOCIAL_PROVIDERS');
/** The HMAC key of the sealed flow cookies. */
export const SOCIAL_COOKIE_KEY = Symbol('SOCIAL_COOKIE_KEY');
