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
/** A secret, or a link that may carry one (`next`), in a query string or a fragment. */
const QUERY_SECRET =
  /([?&;#](?:password|passwd|pwd|mdp|token|access_token|refresh_token|id_token|secret|client_secret|api_?key|apikey|otp|code|state|next)=)[^&\s#]*/gi;
/** An `Authorization: Bearer …` value written in free text. */
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
/** A JSON Web Token (`eyJ…` header, payload, signature). */
const JWT = /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}(?:\.[A-Za-z0-9_-]*)?/g;
/** An email, also URL-encoded (`aicha%40example.cm`). */
const EMAIL = /[A-Za-z0-9._%+-]+(?:@|%40)[A-Za-z0-9.-]+\.[A-Za-z]{2,}/gi;
/**
 * Nine digits or more, optionally after + or 00, with up to three spaces, dots or dashes
 * between them; glued to an underscore (`user_699123456`) still counts.
 */
const PHONE = /(?<![A-Za-z0-9-])(?:\+|00)?\d(?:[\s.-]{0,3}\d){8,}(?![A-Za-z0-9-])/g;
/** An ISBN-13 is a 978/979 number of 13 digits: a book, not a phone. */
const ISBN13 = /^97[89]\d{10}$/;
const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF]/g;
/** A client address: an IPv4, or an IPv6 (full, or shortened with `::`). */
const IPV4 = /(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?![\w.])/g;
/**
 * A secret written as `key=value` or `"key": "value"` in free text (a log line, a JSON body): the
 * key may carry a suffix (`secret_key`, `password_hash`, `tokenValue`), a quoted value goes whole.
 */
const KEY_VALUE_SECRET =
  /((?:password|passwd|pwd|token|secret|api[_-]?key|authorization|cookie|session)[\w-]*["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s"',;&}]+)/gi;
/** An `Authorization:` or `Cookie:` line: whatever its scheme, the rest of the line is the credential. */
const CREDENTIAL_LINE = /\b((?:proxy-)?authorization|(?:set-)?cookie)(\s*[:=]\s*)[^\r\n]*/gi;
/** HTTP basic credentials (`Basic dXNlcjpwYXNz`) and payment provider keys (`sk_<mode>_…`). */
const BASIC_AUTH = /\bBasic\s+[A-Za-z0-9+/=]{8,}/g;
const PROVIDER_KEY = /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{8,}/g;
const IPV6 =
  /(?<![\w:])(?:(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){1,7}:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6})?|::(?:[0-9a-f]{1,4}:){0,6}[0-9a-f]{1,4})(?![\w:])/gi;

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
  "forwarded",
  "x-client-ip",
  "x-cluster-client-ip",
  "fastly-client-ip",
]);

/**
 * Field names whose value is a secret or a contact detail, wherever they appear: an exact name,
 * or a name holding one of the parts below (`phoneNumber`, `userEmail`, `x-api-key`, `jwt`…).
 */
const SECRET_KEYS = new Set(["code", "state", "otp"]);
const SECRET_KEY_PARTS = [
  "password",
  "passwd",
  "token",
  "secret",
  "cookie",
  "authorization",
  "email",
  "phone",
  "address",
  "apikey",
  "api_key",
  "api-key",
  "session",
  "jwt",
  "signature",
  "x-vercel-ip",
];

/** Sentry's own identifiers and metadata: never personal, left as they are. */
const UNTOUCHED_KEYS = new Set(["event_id", "trace_id", "span_id", "parent_span_id", "release", "sdk", "debug_meta"]);

/**
 * `tags`, `contexts` and `extra` are allowlists: a tag our reporter sets, a context the SDK
 * fills about the runtime; any other value becomes `[redacted]` (a denylist always misses one).
 * `extra` is never set by our code, so every value of it is redacted.
 */
const SAFE_TAGS = new Set(["source", "requestId", "errorCode", "status", "job", "runtime", "transaction", "level", "environment", "release", "handled", "mechanism"]);
const SAFE_CONTEXTS = new Set(["trace", "runtime", "os", "app", "device", "culture", "cloud_resource", "otel", "browser", "react", "nextjs", "response"]);

/** An event our own reporter sent (its `source` tag): its exception message is ours, scrubbed. */
const REPORTED_SOURCES = new Set(["http", "cron"]);

/** Full-width and other compatibility digits become ASCII first (NFKC), so they are caught. */
export function scrubErrorText(text: string): string {
  return text
    .replace(ZERO_WIDTH, "")
    .normalize("NFKC")
    .replace(URL_CREDENTIALS, "$1[credentials]@")
    .replace(BEARER, `Bearer ${REDACTED}`)
    .replace(JWT, "[jwt]")
    .replace(QUERY_SECRET, `$1${REDACTED}`)
    .replace(EMAIL, "[email]")
    .replace(PHONE, (match) => (ISBN13.test(match.replace(/\D/g, "")) ? match : "[phone]"))
    .replace(IPV4, "[ip]")
    .replace(IPV6, "[ip]")
    .replace(BASIC_AUTH, `Basic ${REDACTED}`)
    .replace(PROVIDER_KEY, "[secret]")
    .replace(CREDENTIAL_LINE, `$1$2${REDACTED}`)
    .replace(KEY_VALUE_SECRET, `$1${REDACTED}`);
}

function isSecretKey(key: string): boolean {
  const lower = key.toLowerCase();
  return SECRET_KEYS.has(lower) || SECRET_KEY_PARTS.some((part) => lower.includes(part));
}

function withoutQuery(url: string): string {
  return url.split(/[?#]/)[0] ?? "";
}

/** Span and breadcrumb attributes that hold a query string or a fragment: dropped whole. */
const QUERY_KEYS = new Set(["http.query", "http.fragment", "url.query", "url.fragment"]);
/** A value that is a URL: absolute, a path, or a relative path with a query or a fragment (`v1/search?q=…`). */
const URL_LIKE = /^(?:[a-z][a-z0-9+.-]*:\/\/\S*|\/\S*|[\w.-]+(?:\/[\w.%-]*)*[?#]\S*)$/i;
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
    if (typeof item !== "string") out[key] = item;
    else if (URL_LIKE.test(item)) out[key] = withoutQuery(item);
    else if (SELECTOR_KEY.test(key) || SELECTOR_SHAPED.test(item)) out[key] = withoutElementAttributes(item);
    else out[key] = item;
  }
  return out;
}

/**
 * Stack frames built from the page's address (`window.onerror` on an inline script) keep the
 * file, never the query: `/fr/search?q=<a name>` must not leave.
 */
function withoutFrameQueries(exception: unknown): unknown {
  if (!isBag(exception) || !Array.isArray(exception.values)) return exception;
  return {
    ...exception,
    values: exception.values.map((item: unknown) => {
      if (!isBag(item) || !isBag(item.stacktrace) || !Array.isArray(item.stacktrace.frames)) return item;
      const frames = item.stacktrace.frames.map((frame: unknown) => {
        if (!isBag(frame)) return frame;
        const out = { ...frame };
        if (typeof out.filename === "string") out.filename = withoutQuery(out.filename);
        if (typeof out.abs_path === "string") out.abs_path = withoutQuery(out.abs_path);
        return out;
      });
      return { ...item, stacktrace: { ...item.stacktrace, frames } };
    }),
  };
}

function scrubValue(value: unknown, depth: number): unknown {
  if (typeof value === "string") return scrubErrorText(value);
  if (value === null || typeof value !== "object") return value;
  if (depth > 8) return "[truncated]";
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (UNTOUCHED_KEYS.has(key)) out[key] = item;
    else if (isSecretKey(key)) out[key] = REDACTED;
    else out[key] = scrubValue(item, depth + 1);
  }
  return out;
}

type Bag = Record<string, unknown>;
const isBag = (value: unknown): value is Bag => value !== null && typeof value === "object" && !Array.isArray(value);

function allowlisted(bag: Bag, safe: Set<string>): Bag {
  return Object.fromEntries(Object.entries(bag).map(([key, item]) => [key, safe.has(key) ? scrubValue(item, 1) : REDACTED]));
}

function scrubRequest(request: Bag): Bag {
  const { cookies: _cookies, data: _data, query_string: _query, env: _env, ...rest } = request;
  if (typeof rest.url === "string") rest.url = withoutQuery(rest.url);
  if (isBag(rest.headers)) {
    rest.headers = Object.fromEntries(
      Object.entries(rest.headers)
        .filter(([name]) => !DROPPED_HEADERS.has(name.toLowerCase()))
        .map(([name, item]) => [name, name.toLowerCase() === "referer" && typeof item === "string" ? withoutQuery(item) : item]),
    );
  }
  return scrubValue(rest, 0) as Bag;
}

/**
 * An exception the SDK captured by itself (uncaught error, unhandled rejection, a browser
 * error) keeps its type and frames but not its message: a library message may print user
 * values no pattern catches. Only our reporter's events (`source` tag) keep theirs.
 */
function withoutForeignMessages(exception: unknown, reported: boolean): unknown {
  if (reported || !isBag(exception) || !Array.isArray(exception.values)) return exception;
  return {
    ...exception,
    values: exception.values.map((item) => (isBag(item) && "value" in item ? { ...item, value: REDACTED } : item)),
  };
}

/** `beforeSend` and `beforeSendTransaction`: the same event with every personal value gone. */
export function scrubErrorEvent<T extends object>(event: T): T {
  const { request, user, tags, contexts, extra, exception, breadcrumbs, ...rest } = event as Bag;
  const reported = isBag(tags) && typeof tags.source === "string" && REPORTED_SOURCES.has(tags.source);
  if (typeof rest.transaction === "string") rest.transaction = withoutQuery(rest.transaction);
  const out = scrubValue(rest, 0) as Bag;
  if (exception !== undefined) out.exception = scrubValue(withoutFrameQueries(withoutForeignMessages(exception, reported)), 0);
  // A non-Error throw the SDK caught by itself (`throw "…"`) also copies its text into
  // `message` and `logentry`: only our reporter's events keep theirs.
  if (!reported) {
    if (typeof out.message === "string") out.message = REDACTED;
    if (isBag(out.logentry)) out.logentry = { message: REDACTED };
  }
  if (isBag(tags)) {
    out.tags = allowlisted(tags, SAFE_TAGS);
    const kept = out.tags as Bag;
    if (typeof kept.transaction === "string") kept.transaction = withoutQuery(kept.transaction);
  }
  if (isBag(contexts)) {
    out.contexts = allowlisted(contexts, SAFE_CONTEXTS);
    // A transaction's root span (pageload) carries the web vitals' selectors in its data.
    const trace = (out.contexts as Bag).trace;
    if (isBag(trace) && isBag(trace.data)) (out.contexts as Bag).trace = { ...trace, data: withoutQueries(trace.data) };
  }
  if (isBag(extra)) out.extra = allowlisted(extra, new Set());
  if (isBag(request)) out.request = scrubRequest(request);
  if (isBag(user)) out.user = typeof user.id === "string" || typeof user.id === "number" ? { id: user.id } : {};
  // Breadcrumbs added with `scope.addBreadcrumb` never went through `beforeBreadcrumb`.
  if (Array.isArray(breadcrumbs)) out.breadcrumbs = breadcrumbs.map((item) => (isBag(item) ? scrubErrorBreadcrumb(item) : item));
  else if (isBag(breadcrumbs) && Array.isArray(breadcrumbs.values))
    out.breadcrumbs = { ...breadcrumbs, values: breadcrumbs.values.map((item: unknown) => (isBag(item) ? scrubErrorBreadcrumb(item) : item)) };
  return out as T;
}

/** One element of a selector path, once its attributes are cut: a tag, then ids and classes. */
const ELEMENT = /^[A-Za-z][A-Za-z0-9-]*(?:[#.][^\s#.[\]"'=]+)*$/;

/**
 * A selector path (`body > main > button.x[aria-label="Rappel de Aicha fait"]`, how the SDK
 * names a clicked element) with every element cut at its first `[`: attributes carry the names
 * of readers and shops, and a label may itself hold `]` or ` > `. A piece that is not a plain
 * element afterwards (the tail of such a label) becomes `?`.
 */
function withoutElementAttributes(path: string): string {
  return path
    .split(" > ")
    .map((part) => {
      const cut = part.split("[")[0] ?? "";
      return ELEMENT.test(cut) ? cut : "?";
    })
    .join(" > ");
}

/**
 * `beforeBreadcrumb`: no request or response body, no query string, scrubbed text. A click or
 * an input (`ui.*`) keeps the element's tag and classes but never its attributes: `aria-label`,
 * `title`, `alt` and `name` carry the names of readers and shops.
 */
export function scrubErrorBreadcrumb<T extends object>(breadcrumb: T): T {
  const { data, ...rest } = breadcrumb as Bag;
  // A console line prints whatever was logged, an exception message included, and the SDK's own
  // `sentry.event` breadcrumb copies an earlier event's message: only the level stays.
  if (rest.category === "console" || rest.category === "sentry.event") {
    const { message: _message, ...kept } = rest;
    return scrubValue(kept, 0) as T;
  }
  if (typeof rest.category === "string" && rest.category.startsWith("ui.") && typeof rest.message === "string")
    rest.message = withoutElementAttributes(rest.message);
  const out = scrubValue(rest, 0) as Bag;
  if (isBag(data)) {
    const { body: _body, request_body_size: _req, response_body_size: _res, ...kept } = data;
    out.data = scrubValue(withoutQueries(kept), 0);
  }
  return out as T;
}

/**
 * `beforeSendSpan` (static spans, `traceLifecycle: 'static'`): a span's name and attributes as
 * they may leave. An interaction span (`ui.*`) is named after the element's selector, so it
 * loses the element's attributes like a click breadcrumb; a query string never stays.
 */
export function scrubErrorSpan<T extends object>(span: T): T {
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
  for (const key of ["span_id", "trace_id", "parent_span_id", "start_timestamp", "timestamp", "op"]) {
    try {
      const item = (span as Bag)[key];
      if (typeof item === "string" || typeof item === "number") out[key] = item;
    } catch {
      // An unreadable id is dropped like the rest.
    }
  }
  return out as T;
}

function scrubSpanParts<T extends object>(span: T): T {
  const { description, data, ...rest } = span as Bag;
  const out = scrubValue(rest, 0) as Bag;
  if (typeof description === "string") {
    const noQuery = description.replace(/\?\S*/g, "");
    const named = typeof rest.op === "string" && rest.op.startsWith("ui.") ? withoutElementAttributes(noQuery) : noQuery;
    out.description = scrubErrorText(named);
  }
  if (isBag(data)) out.data = scrubValue(withoutQueries(data), 0);
  return out as T;
}

/**
 * The values both scrubbers must remove (API and web): an email, a Cameroonian phone, a cookie,
 * a token in a query string and a sign-in body; and the forms a first review found passing.
 * Used by their tests, never by the app.
 */
export const ERROR_SCRUB_CASES = {
  email: "aicha@example.cm",
  phone: "+237 6 99 12 34 56",
  nationalPhone: "6 99 12 34 56",
  cookie: "access=secret-jwt; refresh=secret-refresh",
  token: "abc123token",
  authBody: '{"email":"aicha@example.cm","password":"hunter22"}',
  /** A click on a button whose label names a person (`htmlTreeAsString` adds `aria-label`). */
  clickedName: "Aicha Ndongo",
  clickBreadcrumb: {
    category: "ui.click",
    message: 'button.inline-flex.h-11.rounded-button[aria-label="Rappel de Aicha Ndongo fait"][type="button"]',
  },
  /** A label that holds a `]` and a ` > ` of its own: its tail must not survive the cut. */
  bracketedClickBreadcrumb: {
    category: "ui.click",
    message: 'main > button.x[aria-label="Commande [n°12] de Aicha > Ndongo"]',
  },
  /** A console line: Next logs a caught error's message, which names a reader. */
  consoleBreadcrumb: {
    category: "console",
    level: "error",
    message: "Error: Commande de Aicha Ndongo, quartier Bastos",
    data: { arguments: ["Commande de Aicha Ndongo, quartier Bastos"], logger: "console" },
  },
  /**
   * An interaction span (INP) is named after the clicked element's selector; its attributes may
   * hold a URL with a query, a query of their own and a contact detail.
   */
  interactionSpan: {
    op: "ui.interaction.click",
    description: 'body > main > button.x[aria-label="Rappel de Aicha Ndongo fait"]',
    data: {
      "url.full": "https://binah.test/orders?q=Aicha+Ndongo",
      "http.query": "q=Aicha+Ndongo",
      "http.fragment": "Aicha",
      "user.email": "aicha@example.cm",
      note: "rappeler aicha@example.cm",
    },
    span_id: "0123456789abcdef",
    trace_id: "0123456789abcdef0123456789abcdef",
  },
  /**
   * Web-vital spans (static lifecycle): the INP span names its target, the pageload span its
   * largest element and each layout-shift source, by selector, attributes included.
   */
  inpSpan: {
    op: "ui.interaction.click",
    description: "body > main > button.x",
    data: { "browser.web_vital.inp.target": 'body > main > button.x[aria-label="Rappel de Aicha Ndongo fait"]' },
  },
  pageloadSpan: {
    op: "pageload",
    description: "/fr/orders",
    data: {
      "lcp.element": 'body > main > img.cover[alt="Photo de Aicha Ndongo"]',
      "cls.source.1": 'div.row[title="Aicha Ndongo, Bastos"]',
    },
  },
  /** An error thrown by an inline script: its frame is the page's address, query included. */
  pageFrameException: {
    values: [
      {
        type: "TypeError",
        stacktrace: {
          frames: [
            {
              filename: "https://binah.test/fr/search?q=Aicha+Ndongo",
              abs_path: "https://binah.test/fr/search?q=Aicha+Ndongo#top",
              lineno: 1,
            },
          ],
        },
      },
    ],
  },
  pageTransaction: "/fr/search?q=Aicha+Ndongo",
  /**
   * A non-Error throw the SDK caught by itself (`throw "…"` in a library, `window.onerror`): the
   * SDK copies the raw text into `message` and `logentry`, and its next `sentry.event` breadcrumb.
   */
  stringThrowEvent: {
    message: "Commande de Aicha Ndongo, quartier Bastos",
    logentry: { message: "Commande de %s, quartier %s", params: ["Aicha Ndongo", "Bastos"] },
    exception: {
      values: [
        {
          type: "Error",
          value: "Commande de Aicha Ndongo, quartier Bastos",
          mechanism: { type: "auto.browser.global_handlers.onerror", handled: false },
        },
      ],
    },
    breadcrumbs: [{ category: "sentry.event", level: "error", message: "Commande de Aicha Ndongo, quartier Bastos" }],
  },
  /** Attribute values a fourth review found passing: an unquoted selector, a relative URL with a query. */
  looseData: {
    "browser.target": "div.row[title=Aicha]",
    "http.target": "v1/search?q=Aicha+Ndongo",
  },
  /** The `transaction` tag is allowlisted: its query must not stay. */
  transactionTag: "/fr/search?q=Aicha+Ndongo",
  /** Free text that once passed the patterns: each must lose the value after the colon. */
  looseText: {
    doubleSpacedPhone: "call 699  12 34 56",
    underscoredPhone: "user_699123456",
    encodedEmail: "aicha%40example.cm",
    fullWidthPhone: "６９９１２３４５６",
    bearer: "Bearer abc.def-ghi_jkl",
    jwt: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1LTEifQ.c2lnbmF0dXJl",
    fragmentToken: "https://binah.test/callback#access_token=frag-secret",
    shortIpv4: "client 10.0.0.42 refused",
    ipv6: "from 2001:db8::7334 refused",
    keyValuePassword: "login failed password=hunter2 for user",
    jsonPassword: '{"login":"a","password":"hunter2"}',
    basicAuth: "Authorization: Basic dXNlcjpwYXNzd29yZA==",
    // Built at run time: no key-shaped literal in the repository.
    providerKey: `charge refused with ${["sk", "live", "51Habcdefgh12345678"].join("_")}`,
    tokenScheme: "Authorization: Token tok-secret-1",
    apiKeyScheme: "authorization: ApiKey key-secret-1",
    quotedPassword: 'password: "hunter two-secret"',
    suffixedSecret: "secret_key=skey-secret-1",
    passwordHash: "password_hash=hash-secret-1",
    tokenValue: "tokenValue=tv-secret-1",
    cookieLine: "Cookie: access=ck-secret-1; refresh=ck-secret-2",
    session: "session=sess-secret-1",
  },
} as const;

/** What each `looseText` case must no longer contain once scrubbed. */
export const LOOSE_TEXT_SECRETS: Record<keyof typeof ERROR_SCRUB_CASES.looseText, string> = {
  doubleSpacedPhone: "699  12 34 56",
  underscoredPhone: "699123456",
  encodedEmail: "aicha%40example",
  fullWidthPhone: "６９９１２３４５６",
  bearer: "abc.def-ghi_jkl",
  jwt: "eyJzdWIiOiJ1LTEifQ",
  fragmentToken: "frag-secret",
  shortIpv4: "10.0.0.42",
  ipv6: "2001:db8::7334",
  keyValuePassword: "hunter2",
  jsonPassword: "hunter2",
  basicAuth: "dXNlcjpwYXNzd29yZA",
  providerKey: "51Habcdefgh12345678",
  tokenScheme: "tok-secret-1",
  apiKeyScheme: "key-secret-1",
  quotedPassword: "two-secret",
  suffixedSecret: "skey-secret-1",
  passwordHash: "hash-secret-1",
  tokenValue: "tv-secret-1",
  cookieLine: "ck-secret-2",
  session: "sess-secret-1",
};
