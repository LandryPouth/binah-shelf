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

const EXTRA_QUERY_SECRET = /([?&;#](?:state|next)=)[^&\s#]*/gi;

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

/**
 * Field names whose value is a secret or a contact detail, wherever they appear: an exact name,
 * or a name holding one of the parts below (`phoneNumber`, `userEmail`, `x-api-key`, `jwt`…).
 */
const SECRET_KEYS = new Set(['code', 'state', 'otp']);
const SECRET_KEY_PARTS = [
  'password',
  'passwd',
  'token',
  'secret',
  'cookie',
  'authorization',
  'email',
  'phone',
  'address',
  'apikey',
  'api_key',
  'api-key',
  'session',
  'jwt',
  'signature',
  'x-vercel-ip',
];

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

/**
 * `tags`, `contexts` and `extra` are allowlists: a tag our reporter sets, a context the SDK
 * fills about the runtime; any other value becomes `[redacted]`. `extra` is never set by our
 * code, so every value of it is redacted.
 */
const SAFE_TAGS = new Set([
  'source',
  'requestId',
  'errorCode',
  'status',
  'job',
  'runtime',
  'transaction',
  'level',
  'environment',
  'release',
  'handled',
  'mechanism',
]);
const SAFE_CONTEXTS = new Set([
  'trace',
  'runtime',
  'os',
  'app',
  'device',
  'culture',
  'cloud_resource',
  'otel',
  'browser',
  'react',
  'nextjs',
  'response',
]);

/** An event our own reporter sent (its `source` tag): its exception message is ours, scrubbed. */
const REPORTED_SOURCES = new Set(['http', 'cron']);

type Bag = Record<string, unknown>;
const isBag = (value: unknown): value is Bag =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** The log redaction's patterns, plus the OAuth `state` and the `next` link. */
export function scrubReportText(text: string): string {
  return scrubText(text).replace(EXTRA_QUERY_SECRET, `$1${REDACTED}`);
}

function isSecretKey(key: string): boolean {
  const lower = key.toLowerCase();
  return (
    SECRET_KEYS.has(lower) ||
    SECRET_KEY_PARTS.some((part) => lower.includes(part))
  );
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
    else if (isSecretKey(key)) out[key] = REDACTED;
    else out[key] = scrubValue(item, depth + 1);
  }
  return out;
}

function allowlisted(bag: Bag, safe: Set<string>): Bag {
  return Object.fromEntries(
    Object.entries(bag).map(([key, item]) => [
      key,
      safe.has(key) ? scrubValue(item, 1) : REDACTED,
    ]),
  );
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
      Object.entries(rest.headers)
        .filter(([name]) => !DROPPED_HEADERS.has(name.toLowerCase()))
        .map(([name, item]) => [
          name,
          name.toLowerCase() === 'referer' && typeof item === 'string'
            ? withoutQuery(item)
            : item,
        ]),
    );
  }
  return scrubValue(rest, 0) as Bag;
}

/**
 * An exception the SDK captured by itself (`onUncaughtException`, `onUnhandledRejection`) keeps
 * its type and frames but not its message: a Prisma or driver message prints the query's
 * values, names included. Only our reporter's events (`source` tag) keep theirs.
 */
function withoutForeignMessages(exception: unknown, reported: boolean): unknown {
  if (reported || !isBag(exception) || !Array.isArray(exception.values))
    return exception;
  return {
    ...exception,
    values: exception.values.map((item: unknown) =>
      isBag(item) && 'value' in item ? { ...item, value: REDACTED } : item,
    ),
  };
}

/** `beforeSend` and `beforeSendTransaction`: the same event with every personal value gone. */
export function scrubEvent<T extends Event>(event: T): T {
  const { request, user, tags, contexts, extra, exception, ...rest } =
    event as Bag;
  const reported =
    isBag(tags) &&
    typeof tags.source === 'string' &&
    REPORTED_SOURCES.has(tags.source);
  const out = scrubValue(rest, 0) as Bag;
  if (exception !== undefined)
    out.exception = scrubValue(withoutForeignMessages(exception, reported), 0);
  if (isBag(tags)) out.tags = allowlisted(tags, SAFE_TAGS);
  if (isBag(contexts)) out.contexts = allowlisted(contexts, SAFE_CONTEXTS);
  if (isBag(extra)) out.extra = allowlisted(extra, new Set());
  if (isBag(request)) out.request = scrubRequest(request);
  if (isBag(user))
    out.user =
      typeof user.id === 'string' || typeof user.id === 'number'
        ? { id: user.id }
        : {};
  return out as T;
}

/** An element's attributes in a `ui.*` breadcrumb (`[aria-label="Rappel de Aicha fait"]`). */
const ELEMENT_ATTRIBUTES = /\[[^\]]*\]/g;

/**
 * `beforeBreadcrumb`: no request or response body, no query string, scrubbed text; a `ui.*`
 * breadcrumb never keeps an element's attributes (they carry names).
 */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  const { data, ...rest } = breadcrumb as Bag;
  if (
    typeof rest.category === 'string' &&
    rest.category.startsWith('ui.') &&
    typeof rest.message === 'string'
  )
    rest.message = rest.message.replace(ELEMENT_ATTRIBUTES, '');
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
