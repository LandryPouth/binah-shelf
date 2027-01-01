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
/** A client address: an IPv4, or an IPv6 (full, or shortened with `::`). */
const IPV4 = /(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?![\w.])/g;
/**
 * A secret written as `key=value` or `"key": "value"` in free text (a log line, a JSON body): the
 * key may carry a suffix (`secret_key`, `password_hash`, `tokenValue`), a quoted value goes whole.
 */
const KEY_VALUE_SECRET =
  /((?:password|passwd|pwd|token|secret|api[_-]?key|authorization|cookie|session)[\w-]*["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s"',;&}]+)/gi;
/** An `Authorization:` or `Cookie:` line: whatever its scheme, the rest of the line is the credential. */
const CREDENTIAL_LINE =
  /\b((?:proxy-)?authorization|(?:set-)?cookie)(\s*[:=]\s*)[^\r\n]*/gi;
/** HTTP basic credentials (`Basic dXNlcjpwYXNz`) and payment provider keys (`sk_<mode>_…`). */
const BASIC_AUTH = /\bBasic\s+[A-Za-z0-9+/=]{8,}/g;
const PROVIDER_KEY = /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{8,}/g;
const IPV6 =
  /(?<![\w:])(?:(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){1,7}:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6})?|::(?:[0-9a-f]{1,4}:){0,6}[0-9a-f]{1,4})(?![\w:])/gi;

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
  'forwarded',
  'x-client-ip',
  'x-cluster-client-ip',
  'fastly-client-ip',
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
  'operationId',
  'providerRef',
  'disbursementId',
  'step',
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
const REPORTED_SOURCES = new Set(['http', 'cron', 'payment']);

type Bag = Record<string, unknown>;
const isBag = (value: unknown): value is Bag =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** The log redaction's patterns, plus the OAuth `state`, the `next` link and client addresses. */
export function scrubReportText(text: string): string {
  return scrubText(text)
    .replace(EXTRA_QUERY_SECRET, `$1${REDACTED}`)
    .replace(IPV4, '[ip]')
    .replace(IPV6, '[ip]')
    .replace(BASIC_AUTH, `Basic ${REDACTED}`)
    .replace(PROVIDER_KEY, '[secret]')
    .replace(CREDENTIAL_LINE, `$1$2${REDACTED}`)
    .replace(KEY_VALUE_SECRET, `$1${REDACTED}`);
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

/** Span and breadcrumb attributes that hold a query string or a fragment: dropped whole. */
const QUERY_KEYS = new Set([
  'http.query',
  'http.fragment',
  'url.query',
  'url.fragment',
]);
/** A value that is a URL: absolute, a path, or a relative path with a query or a fragment (`v1/search?q=…`). */
const URL_LIKE =
  /^(?:[a-z][a-z0-9+.-]*:\/\/\S*|\/\S*|[\w.-]+(?:\/[\w.%-]*)*[?#]\S*)$/i;
/**
 * Attributes that name an element by its selector (web vitals: the INP target, the LCP
 * element, each layout-shift source), and any value shaped like a selector with attributes.
 */
const SELECTOR_KEY = /(?:^|\.)(?:inp\.target|lcp\.element|cls\.source\.\d+)$/;
const SELECTOR_SHAPED = /\[[A-Za-z-]+=/;

/**
 * Attributes of a breadcrumb or a span: no query string or fragment left in any URL, and no
 * element attribute (`aria-label`, `alt`, `title`, `name`) left in any selector.
 */
function withoutQueries(data: Bag): Bag {
  const out: Bag = {};
  for (const [key, item] of Object.entries(data)) {
    if (QUERY_KEYS.has(key)) continue;
    if (typeof item !== 'string') out[key] = item;
    else if (URL_LIKE.test(item)) out[key] = withoutQuery(item);
    else if (SELECTOR_KEY.test(key) || SELECTOR_SHAPED.test(item))
      out[key] = withoutElementAttributes(item);
    else out[key] = item;
  }
  return out;
}

/** Stack frames built from a page's address keep the file, never the query. */
function withoutFrameQueries(exception: unknown): unknown {
  if (!isBag(exception) || !Array.isArray(exception.values)) return exception;
  return {
    ...exception,
    values: exception.values.map((item: unknown) => {
      if (
        !isBag(item) ||
        !isBag(item.stacktrace) ||
        !Array.isArray(item.stacktrace.frames)
      )
        return item;
      const frames = item.stacktrace.frames.map((frame: unknown) => {
        if (!isBag(frame)) return frame;
        const out = { ...frame };
        if (typeof out.filename === 'string')
          out.filename = withoutQuery(out.filename);
        if (typeof out.abs_path === 'string')
          out.abs_path = withoutQuery(out.abs_path);
        return out;
      });
      return { ...item, stacktrace: { ...item.stacktrace, frames } };
    }),
  };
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
  const {
    request,
    user,
    tags,
    contexts,
    extra,
    exception,
    breadcrumbs,
    ...rest
  } = event as Bag;
  const reported =
    isBag(tags) &&
    typeof tags.source === 'string' &&
    REPORTED_SOURCES.has(tags.source);
  if (typeof rest.transaction === 'string')
    rest.transaction = withoutQuery(rest.transaction);
  const out = scrubValue(rest, 0) as Bag;
  if (exception !== undefined)
    out.exception = scrubValue(
      withoutFrameQueries(withoutForeignMessages(exception, reported)),
      0,
    );
  // A non-Error throw the SDK caught by itself (`throw "…"`) also copies its text into
  // `message` and `logentry`: only our reporter's events keep theirs.
  if (!reported) {
    if (typeof out.message === 'string') out.message = REDACTED;
    if (isBag(out.logentry)) out.logentry = { message: REDACTED };
  }
  if (isBag(tags)) {
    const kept = allowlisted(tags, SAFE_TAGS);
    if (typeof kept.transaction === 'string')
      kept.transaction = withoutQuery(kept.transaction);
    out.tags = kept;
  }
  if (isBag(contexts)) {
    const safe = allowlisted(contexts, SAFE_CONTEXTS);
    // A transaction's root span carries selectors in its data, like a span.
    if (isBag(safe.trace) && isBag(safe.trace.data))
      safe.trace = { ...safe.trace, data: withoutQueries(safe.trace.data) };
    out.contexts = safe;
  }
  if (isBag(extra)) out.extra = allowlisted(extra, new Set());
  if (isBag(request)) out.request = scrubRequest(request);
  if (isBag(user))
    out.user =
      typeof user.id === 'string' || typeof user.id === 'number'
        ? { id: user.id }
        : {};
  // Breadcrumbs added with `scope.addBreadcrumb` never went through `beforeBreadcrumb`.
  const scrubCrumb = (item: unknown): unknown =>
    isBag(item) ? scrubBreadcrumb(item) : item;
  if (Array.isArray(breadcrumbs)) out.breadcrumbs = breadcrumbs.map(scrubCrumb);
  else if (isBag(breadcrumbs) && Array.isArray(breadcrumbs.values))
    out.breadcrumbs = {
      ...breadcrumbs,
      values: breadcrumbs.values.map(scrubCrumb),
    };
  return out as T;
}

/** One element of a selector path, once its attributes are cut: a tag, then ids and classes. */
const ELEMENT = /^[A-Za-z][A-Za-z0-9-]*(?:[#.][^\s#.[\]"'=]+)*$/;

/**
 * A selector path (`body > main > button.x[aria-label="Rappel de Aicha fait"]`) with every
 * element cut at its first `[`: attributes carry names, and a label may itself hold `]` or
 * ` > `. A piece that is not a plain element afterwards (the tail of such a label) becomes `?`.
 */
function withoutElementAttributes(path: string): string {
  return path
    .split(' > ')
    .map((part) => {
      const cut = part.split('[')[0] ?? '';
      return ELEMENT.test(cut) ? cut : '?';
    })
    .join(' > ');
}

/**
 * `beforeBreadcrumb`: no request or response body, no query string, scrubbed text; a `ui.*`
 * breadcrumb never keeps an element's attributes (they carry names).
 */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  const { data, ...rest } = breadcrumb as Bag;
  // A console line prints whatever was logged, an exception message included, and the SDK's own
  // `sentry.event` breadcrumb copies an earlier event's message: only the level stays.
  if (rest.category === 'console' || rest.category === 'sentry.event') {
    const { message: _message, ...kept } = rest;
    return scrubValue(kept, 0) as Breadcrumb;
  }
  if (
    typeof rest.category === 'string' &&
    rest.category.startsWith('ui.') &&
    typeof rest.message === 'string'
  )
    rest.message = withoutElementAttributes(rest.message);
  const out = scrubValue(rest, 0) as Bag;
  if (isBag(data)) {
    const {
      body: _body,
      request_body_size: _req,
      response_body_size: _res,
      ...kept
    } = data;
    out.data = scrubValue(withoutQueries(kept), 0);
  }
  return out as Breadcrumb;
}

/**
 * `beforeSendSpan` (static spans, `traceLifecycle: 'static'`): a span's name and attributes as
 * they may leave. An interaction span (`ui.*`) loses the element's attributes like a click
 * breadcrumb; a query string never stays.
 */
export function scrubSpan<T extends object>(span: T): T {
  // The SDK sends a span unmodified when `beforeSendSpan` throws: fail closed instead.
  try {
    return scrubSpanParts(span);
  } catch {
    return redactedSpan(span);
  }
}

/** A span the scrubber could not read: its ids and timing stay, nothing it carried does. */
function redactedSpan<T extends object>(span: T): T {
  const out: Bag = { description: REDACTED, data: {} };
  for (const key of [
    'span_id',
    'trace_id',
    'parent_span_id',
    'start_timestamp',
    'timestamp',
    'op',
  ]) {
    try {
      const item = (span as Bag)[key];
      if (typeof item === 'string' || typeof item === 'number') out[key] = item;
    } catch {
      // An unreadable id is dropped like the rest.
    }
  }
  return out as T;
}

function scrubSpanParts<T extends object>(span: T): T {
  const { description, data, ...rest } = span as Bag;
  const out = scrubValue(rest, 0) as Bag;
  if (typeof description === 'string') {
    const noQuery = description.replace(/\?\S*/g, '');
    const named =
      typeof rest.op === 'string' && rest.op.startsWith('ui.')
        ? withoutElementAttributes(noQuery)
        : noQuery;
    out.description = scrubReportText(named);
  }
  if (isBag(data)) out.data = scrubValue(withoutQueries(data), 0);
  return out as T;
}
