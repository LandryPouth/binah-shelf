/**
 * Longest the session renewal route (`app/api/v1/auth/renew/route.ts`) waits for the API
 * before answering 502: a hung API never holds the browser's request. It lives here, not
 * in the route file, because a route file may export only route handlers and config:
 * Next's generated route types reject any other export.
 */
export const RENEW_TIMEOUT_MS = 5_000;
