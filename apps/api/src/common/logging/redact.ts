/**
 * Removes personal data and secrets from what is about to be logged (Cameroon law
 * 2024/017: names, phones, addresses and payout numbers never reach the logs).
 *
 * Structured fields are an ALLOWLIST: a key is written only when it is listed in
 * `SAFE_KEYS` below, and then only as a primitive; any other key's value becomes
 * `[redacted]`, whatever its name. Two review rounds showed that a list of
 * sensitive key names always misses one (plurals, compounds, synonyms, numbers).
 * Free text (the message, the path, a stack) is scrubbed of what looks like an
 * email, a phone number, connection credentials or a secret in a query string;
 * it cannot catch a name, so code never interpolates user data into a message.
 *
 * To log a new field, add its key here (in camelCase, as written by the code),
 * only if its value can never be personal data or a secret. Review it like code.
 */
export const SAFE_KEYS = new Set([
  // written by the logger and the request middleware
  'level',
  'time',
  'requestId',
  'method',
  'path',
  'status',
  'durationMs',
  'context',
  // errors: constants only (see CODE_KEYS)
  'code',
  'errorCode',
  'errorType',
  // catalogue identifiers and numbers, never personal
  'bookSlug',
  'storeSlug',
  'listingSlug',
  'isbn',
  'priceXaf',
  'quantity',
  'count',
]);

/** Keys whose value is kept only when it is a code constant of ours or of a library. */
const CODE_KEYS = new Set(['code', 'errorCode']);
const CODE_CONSTANT = /^(?:[A-Z][A-Z0-9_]*|P\d{4})$/;

export const REDACTED = '[redacted]';

/** `scheme://user:password@` up to the last `@` before the host, whatever the password holds. */
const URL_CREDENTIALS = /([a-z][a-z0-9+.-]*:\/\/)[^\s'"<>]*@/gi;
/** A secret passed in a query string or a fragment. */
const QUERY_SECRET =
  /([?&;#](?:password|passwd|pwd|mdp|token|access_token|refresh_token|id_token|secret|client_secret|api_?key|apikey|otp|code)=)[^&\s#]*/gi;
/**
 * A word naming one of MMGate v1's identity routes (story 08-05): its path holds the v1 user and
 * password, so the whole word goes.
 */
const IDENTITY_ROUTE = /(?:INSERIDENTITE|VERIFIDENTITE)/i;
const WORD = /[^\s'"<>]+/g;

/** The v1 password itself, plain or URL-encoded, wherever it is written. */
function withoutV1Password(text: string): string {
  const password = process.env.MMGATE_V1_PASSWORD?.trim();
  if (!password || password.length < 6) return text;
  return text.replaceAll(password, REDACTED).replaceAll(encodeURIComponent(password), REDACTED);
}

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
const PHONE =
  /(?<![A-Za-z0-9-])(?:\+|00)?\d(?:[\s.-]{0,3}\d){8,}(?![A-Za-z0-9-])/g;
/** An ISBN-13 is a 978/979 number of 13 digits: a book, not a phone. */
const ISBN13 = /^97[89]\d{10}$/;
const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF]/g;
/** A V8 stack frame: `at fn (file:line:col)` or `at file:line:col`. */
const V8_FRAME = /^\s+at (?:[^()\n]+ \()?[^\s()]+:\d+:\d+\)?$/;
/** The first line of a reduced stack: an error type alone, never a message. */
const ERROR_TYPE = /^[A-Za-z_$][\w$.]*$/;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A path whose segments may hide a phone glued to letters or underscores
 * (`tel-699112233`, `699_112_233`): a segment holding nine digits or more is
 * replaced whole, unless it is an ISBN-13 or a UUID (our ids).
 */
export function scrubPath(path: string): string {
  return scrubText(
    path
      .split('/')
      .map((segment) => {
        const digits = segment.replace(/\D/g, '');
        if (digits.length < 9 || ISBN13.test(digits) || UUID.test(segment))
          return segment;
        return '[phone]';
      })
      .join('/'),
  );
}

/** Full-width and other compatibility digits become ASCII first (NFKC), so they are caught. */
export function scrubText(text: string): string {
  return withoutV1Password(text)
    .replace(ZERO_WIDTH, '')
    .normalize('NFKC')
    .replace(WORD, (word) => (IDENTITY_ROUTE.test(word) ? '[identity-route]' : word))
    .replace(URL_CREDENTIALS, '$1[credentials]@')
    .replace(BEARER, `Bearer ${REDACTED}`)
    .replace(JWT, '[jwt]')
    .replace(QUERY_SECRET, `$1${REDACTED}`)
    .replace(EMAIL, '[email]')
    .replace(PHONE, (match) =>
      ISBN13.test(match.replace(/\D/g, '')) ? match : '[phone]',
    );
}

/**
 * How many leading lines of a stack hold the error's message (`Name: message`, the
 * message possibly spanning lines). Those lines are user text, even when one of them
 * looks like a frame, so `stackFrames` skips them.
 */
export function messageLines(stack: string, message: string | undefined): number {
  if (!message) return 1;
  const at = stack.indexOf(message);
  if (at < 0) return 1;
  return stack.slice(0, at + message.length).split('\n').length;
}

/**
 * Only the V8 frames of a stack (and an error type alone on the first line). The
 * first `headerLines` lines are the message and are never kept.
 */
export function stackFrames(stack: string, headerLines = 1): string {
  const lines = stack.split('\n');
  const head = lines[0] && ERROR_TYPE.test(lines[0]) ? [lines[0]] : [];
  const kept = lines
    .slice(Math.max(headerLines, 1))
    .filter((line) => V8_FRAME.test(line));
  return [...head, ...kept].join('\n');
}

/** An error's name when it is a type identifier; anything else is redacted. */
export function errorTypeOf(error: Error): string {
  return ERROR_TYPE.test(error.name) ? error.name : REDACTED;
}

/** An error reduced to what cannot carry user data: its type, its library code, its frames. */
export function describeError(error: Error): Record<string, unknown> {
  const code = (error as { code?: unknown }).code;
  return {
    errorType: errorTypeOf(error),
    ...(typeof code === 'string' && CODE_CONSTANT.test(code)
      ? { errorCode: code }
      : {}),
    stack: stackFrames(
      error.stack ?? '',
      messageLines(error.stack ?? '', error.message),
    ),
  };
}

function safePrimitive(key: string, value: unknown): unknown {
  if (CODE_KEYS.has(key))
    return typeof value === 'string' && CODE_CONSTANT.test(value)
      ? value
      : REDACTED;
  if (typeof value === 'string') return scrubText(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();
  if (value === null || value === undefined) return value;
  return REDACTED;
}

/**
 * Structured fields: allowlisted keys keep a scrubbed primitive, every other key is
 * `[redacted]`. A string is scrubbed, an array is redacted element by element, an
 * Error is reduced by `describeError`.
 */
export function redact(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return scrubText(value);
  if (typeof value === 'bigint') return value.toString();
  if (value === null || typeof value !== 'object') return value;
  if (depth > 6) return '[truncated]';
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return describeError(value);
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    out[key] = SAFE_KEYS.has(key) ? safePrimitive(key, v) : REDACTED;
  }
  return out;
}
