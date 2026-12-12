import type { Breadcrumb, Event } from '@sentry/node';
import { REDACTED, scrubText } from '../logging/redact.js';

/**
 * What an error report may carry when it leaves for Sentry (story 14-01, Cameroon law
 * 2024/017): never a reader's email or phone, a cookie, a token, an OAuth code or state, a
 * password, a request body or a client address. Request bodies are dropped on every route
 * (sign-in and webhook bodies included); the request id stays, it joins the report to the logs.
 *
 * Free text goes through the log redaction (`scrubText`), plus the OAuth `state` and the
 * `next` link the logs never see in a query string. The web's scrubber
 * (`packages/shared/src/error-scrub.ts`) follows the same rules; scrub.spec.ts runs the same
 * cases on both.
 */

const EXTRA_QUERY_SECRET = /([?&;](?:state|next)=)[^&\s#]*/gi;

/** Request headers that carry a session, a secret or the client's address. */
const DROPPED_HEADERS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-binah-edge',
  'x-binah-client-ip',
  'x-forwarded-for',
  'x-real-ip',
  'x-vercel-forwarded-for',
  'cf-connecting-ip',
  'true-client-ip',
]);

/** Field names whose value is a secret or a contact detail, wherever they appear. */
const SECRET_KEYS = new Set([
  'password',
  'passwd',
  'token',
  'access_token',
  'refresh_token',
  'id_token',
  'accesstoken',
  'refreshtoken',
  'code',
  'state',
  'secret',
  'otp',
  'cookie',
  'cookies',
  'authorization',
  'email',
  'phone',
  'ip_address',
]);

/** Sentry's own identifiers and metadata: never personal, left as they are. */
const UNTOUCHED_KEYS = new Set([
  'event_id',
  'trace_id',
  'span_id',
  'parent_span_id',
  'release',
  'sdk',
  'debug_meta',
]);

type Bag = Record<string, unknown>;
const isBag = (value: unknown): value is Bag =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

export function scrubReportText(text: string): string {
  return scrubText(text.replace(EXTRA_QUERY_SECRET, `$1${REDACTED}`));
}

function withoutQuery(url: string): string {
  return url.split(/[?#]/)[0] ?? '';
}

function scrubValue(value: unknown, depth: number): unknown {
  if (typeof value === 'string') return scrubReportText(value);
  if (value === null || typeof value !== 'object') return value;
  if (depth > 8) return '[truncated]';
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, depth + 1));
  const out: Bag = {};
  for (const [key, item] of Object.entries(value)) {
    if (UNTOUCHED_KEYS.has(key)) out[key] = item;
    else if (SECRET_KEYS.has(key.toLowerCase())) out[key] = REDACTED;
    else out[key] = scrubValue(item, depth + 1);
  }
  return out;
}

function scrubRequest(request: Bag): Bag {
  const {
    cookies: _cookies,
    data: _data,
    query_string: _query,
    env: _env,
    ...rest
  } = request;
  if (typeof rest.url === 'string') rest.url = withoutQuery(rest.url);
  if (isBag(rest.headers)) {
    rest.headers = Object.fromEntries(
      Object.entries(rest.headers).filter(
        ([name]) => !DROPPED_HEADERS.has(name.toLowerCase()),
      ),
    );
  }
  return scrubValue(rest, 0) as Bag;
}

/** `beforeSend` and `beforeSendTransaction`: the same event with every personal value gone. */
export function scrubEvent<T extends Event>(event: T): T {
  const { request, user, ...rest } = event as Bag;
  const out = scrubValue(rest, 0) as Bag;
  if (isBag(request)) out.request = scrubRequest(request);
  if (isBag(user))
    out.user =
      typeof user.id === 'string' || typeof user.id === 'number'
        ? { id: user.id }
        : {};
  return out as T;
}

/** `beforeBreadcrumb`: no request or response body, no query string, scrubbed text. */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  const { data, ...rest } = breadcrumb as Bag;
  const out = scrubValue(rest, 0) as Bag;
  if (isBag(data)) {
    const {
      body: _body,
      request_body_size: _req,
      response_body_size: _res,
      ...kept
    } = data;
    for (const key of ['url', 'to', 'from'] as const) {
      const value = kept[key];
      if (typeof value === 'string') kept[key] = withoutQuery(value);
    }
    out.data = scrubValue(kept, 0);
  }
  return out as Breadcrumb;
}
