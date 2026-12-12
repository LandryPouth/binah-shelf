/**
 * What an error report may carry when it leaves for the error service (story 14-01, Cameroon
 * law 2024/017): never a reader's email or phone, a cookie, a token, an OAuth code or state,
 * a password, a request body or a client address.
 *
 * The web's three runtimes (browser, server, edge) use this module. The API keeps its own
 * copy built on its log redaction (`apps/api/src/common/reporting/scrub.ts`, which cannot
 * import this package at run time); its spec runs `ERROR_SCRUB_CASES` on both, so they agree.
 *
 * The text patterns are those of `apps/api/src/common/logging/redact.ts`.
 */

export const REDACTED = "[redacted]";

const URL_CREDENTIALS = /([a-z][a-z0-9+.-]*:\/\/)[^\s'"<>]*@/gi;
/** A secret, or a link that may carry one (`next`), passed in a query string. */
const QUERY_SECRET =
  /([?&;](?:password|passwd|pwd|mdp|token|access_token|refresh_token|id_token|secret|client_secret|api_?key|apikey|otp|code|state|next)=)[^&\s#]*/gi;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** Nine digits or more, optionally after + or 00, with spaces, dots or dashes between them. */
const PHONE = /(?<![\w-])(?:\+|00)?\d(?:[\s.-]?\d){8,}(?![\w-])/g;
/** An ISBN-13 is a 978/979 number of 13 digits: a book, not a phone. */
const ISBN13 = /^97[89]\d{10}$/;
const ZERO_WIDTH = /[​-‍⁠﻿]/g;

/** Request headers that carry a session, a secret or the client's address. */
const DROPPED_HEADERS = new Set([
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "x-binah-edge",
  "x-binah-client-ip",
  "x-forwarded-for",
  "x-real-ip",
  "x-vercel-forwarded-for",
  "cf-connecting-ip",
  "true-client-ip",
]);

/** Field names whose value is a secret or a contact detail, wherever they appear. */
const SECRET_KEYS = new Set([
  "password",
  "passwd",
  "token",
  "access_token",
  "refresh_token",
  "id_token",
  "accesstoken",
  "refreshtoken",
  "code",
  "state",
  "secret",
  "otp",
  "cookie",
  "cookies",
  "authorization",
  "email",
  "phone",
  "ip_address",
]);

/** Sentry's own identifiers and metadata: never personal, left as they are. */
const UNTOUCHED_KEYS = new Set(["event_id", "trace_id", "span_id", "parent_span_id", "release", "sdk", "debug_meta"]);

export function scrubErrorText(text: string): string {
  return text
    .replace(ZERO_WIDTH, "")
    .replace(URL_CREDENTIALS, "$1[credentials]@")
    .replace(QUERY_SECRET, `$1${REDACTED}`)
    .replace(EMAIL, "[email]")
    .replace(PHONE, (match) => (ISBN13.test(match.replace(/\D/g, "")) ? match : "[phone]"));
}

function withoutQuery(url: string): string {
  return url.split(/[?#]/)[0] ?? "";
}

function scrubValue(value: unknown, depth: number): unknown {
  if (typeof value === "string") return scrubErrorText(value);
  if (value === null || typeof value !== "object") return value;
  if (depth > 8) return "[truncated]";
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (UNTOUCHED_KEYS.has(key)) out[key] = item;
    else if (SECRET_KEYS.has(key.toLowerCase())) out[key] = REDACTED;
    else out[key] = scrubValue(item, depth + 1);
  }
  return out;
}

type Bag = Record<string, unknown>;
const isBag = (value: unknown): value is Bag => value !== null && typeof value === "object" && !Array.isArray(value);

function scrubRequest(request: Bag): Bag {
  const { cookies: _cookies, data: _data, query_string: _query, env: _env, ...rest } = request;
  if (typeof rest.url === "string") rest.url = withoutQuery(rest.url);
  if (isBag(rest.headers)) {
    rest.headers = Object.fromEntries(
      Object.entries(rest.headers).filter(([name]) => !DROPPED_HEADERS.has(name.toLowerCase())),
    );
  }
  return scrubValue(rest, 0) as Bag;
}

/** `beforeSend`: the event as it may leave, or the same shape with every personal value gone. */
export function scrubErrorEvent<T extends object>(event: T): T {
  const { request, user, ...rest } = event as Bag;
  const out = scrubValue(rest, 0) as Bag;
  if (isBag(request)) out.request = scrubRequest(request);
  if (isBag(user)) out.user = typeof user.id === "string" || typeof user.id === "number" ? { id: user.id } : {};
  return out as T;
}

/** `beforeBreadcrumb`: no request or response body, no query string, scrubbed text. */
export function scrubErrorBreadcrumb<T extends object>(breadcrumb: T): T {
  const { data, ...rest } = breadcrumb as Bag;
  const out = scrubValue(rest, 0) as Bag;
  if (isBag(data)) {
    const { body: _body, request_body_size: _req, response_body_size: _res, ...kept } = data;
    for (const key of ["url", "to", "from"] as const) {
      if (typeof kept[key] === "string") kept[key] = withoutQuery(kept[key] as string);
    }
    out.data = scrubValue(kept, 0);
  }
  return out as T;
}

/**
 * The values both scrubbers must remove (API and web): an email, a Cameroonian phone, a cookie,
 * a token in a query string and a sign-in body. Used by their tests, never by the app.
 */
export const ERROR_SCRUB_CASES = {
  email: "aicha@example.cm",
  phone: "+237 6 99 12 34 56",
  nationalPhone: "6 99 12 34 56",
  cookie: "access=secret-jwt; refresh=secret-refresh",
  token: "abc123token",
  authBody: '{"email":"aicha@example.cm","password":"hunter22"}',
} as const;
