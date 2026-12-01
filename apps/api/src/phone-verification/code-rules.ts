import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

/**
 * The rules of the Code-whatsapp boards (story 03-02, confirmed by the human on
 * 01/12/2026): pure functions with the clock passed in, so every limit is unit-tested.
 */

/** A code is valid 10 minutes. */
export const CODE_TTL_MS = 10 * 60_000;
/** 3 wrong tries kill the code. */
export const MAX_ATTEMPTS = 3;
/** 3 codes an hour per account. */
export const CODES_PER_HOUR = 3;
export const HOUR_MS = 3600_000;
/**
 * 5 codes an hour to one number, every account together: a number cannot be flooded (nor
 * Meta billed for it) by opening accounts (review 1).
 */
export const CODES_PER_NUMBER_PER_HOUR = 5;
/** « Renvoyer » to the same number after 60 s. */
export const RESEND_AFTER_MS = 60_000;
/** A verification counts for an application during 30 days. */
export const VERIFIED_FOR_MS = 30 * 24 * HOUR_MS;

/** The limits read the last hour, the callback the last 24 h: unverified rows live that long. */
export const UNVERIFIED_KEPT_MS = 24 * HOUR_MS;

/** Only for development and tests: production refuses to start without its own pepper. */
const DEV_PEPPER = 'binah-dev-only-phone-code-pepper-never-in-production';
const PEPPER_MIN_LENGTH = 32;

/** Six digits from the CSPRNG; `pick` is for tests only. */
export function generateCode(pick: (max: number) => number = (max) => randomInt(0, max)): string {
  return String(pick(1_000_000)).padStart(6, '0');
}

export interface HashContext {
  pepper: string;
  userId: string;
  phoneE164: string;
}

/**
 * HMAC-SHA-256 of the code under the server pepper, bound to the account and the number:
 * what is stored. The code is never written anywhere; a database leak without the pepper
 * leaves a million candidates per row, and a row is useless for another account or number.
 */
export function hashCode(code: string, { pepper, userId, phoneE164 }: HashContext): string {
  return createHmac('sha256', pepper).update(`${userId}\n${phoneE164}\n${code}`).digest('hex');
}

/** Constant-time comparison of the typed code's hash with the stored one. */
export function codesMatch(code: string, storedHash: string, context: HashContext): boolean {
  const typed = Buffer.from(hashCode(code, context), 'hex');
  const stored = Buffer.from(storedHash, 'hex');
  return typed.length === stored.length && timingSafeEqual(typed, stored);
}

/** `PHONE_CODE_PEPPER` (32+ characters) outside development and tests, where a dev pepper stands in. */
export function phoneCodePepper(env: NodeJS.ProcessEnv = process.env): string {
  const pepper = env.PHONE_CODE_PEPPER?.trim();
  const devLike = env.NODE_ENV === 'development' || env.NODE_ENV === 'test';
  if (!pepper) {
    if (devLike) return DEV_PEPPER;
    throw new Error(
      'PHONE_CODE_PEPPER is missing: set a random secret of 32+ characters in the API environment (openssl rand -base64 48)',
    );
  }
  if (pepper.length < PEPPER_MIN_LENGTH && !devLike)
    throw new Error(`PHONE_CODE_PEPPER is too short: at least ${PEPPER_MIN_LENGTH} characters`);
  return pepper;
}

export interface CodeRow {
  expiresAt: Date;
  attempts: number;
  consumedAt: Date | null;
}

/** Live: unexpired, unspent, under 3 wrong tries. A missing row is dead too. */
export function codeState(row: CodeRow | null, now: Date): 'live' | 'dead' {
  if (!row || row.consumedAt) return 'dead';
  if (row.expiresAt.getTime() <= now.getTime()) return 'dead';
  return row.attempts >= MAX_ATTEMPTS ? 'dead' : 'live';
}

export type IssueDecision =
  | { ok: true }
  | { ok: false; reason: 'hourly' | 'resend' | 'number'; retryAfterMs: number };

/**
 * May the account have a new code for `phoneE164`? `recent` are its codes sent (or being
 * sent) in the last hour or more; a code Meta never accepted for lack of service is not in
 * it. 3 an hour, then wait until the oldest leaves the hour; the same number again only 60 s
 * after its last code (another number is « Changer de numéro », bounded by the hourly cap).
 */
export function issueDecision(
  recent: readonly { createdAt: Date; phoneE164: string }[],
  phoneE164: string,
  now: Date,
): IssueDecision {
  const t = now.getTime();
  const inHour = recent
    .map((r) => ({ at: r.createdAt.getTime(), phoneE164: r.phoneE164 }))
    .filter((r) => r.at > t - HOUR_MS)
    .sort((a, b) => a.at - b.at);
  if (inHour.length >= CODES_PER_HOUR) {
    const oldestCounted = inHour[inHour.length - CODES_PER_HOUR]!.at;
    return { ok: false, reason: 'hourly', retryAfterMs: oldestCounted + HOUR_MS - t };
  }
  const lastSame = inHour.filter((r) => r.phoneE164 === phoneE164).at(-1);
  if (lastSame && t - lastSame.at < RESEND_AFTER_MS)
    return { ok: false, reason: 'resend', retryAfterMs: lastSame.at + RESEND_AFTER_MS - t };
  return { ok: true };
}

/**
 * May `phoneE164` get one more code? `recent` are the codes counted for that number, every
 * account together, in the last hour or more.
 */
export function numberDecision(recent: readonly { createdAt: Date }[], now: Date): IssueDecision {
  const t = now.getTime();
  const inHour = recent
    .map((r) => r.createdAt.getTime())
    .filter((at) => at > t - HOUR_MS)
    .sort((a, b) => a - b);
  if (inHour.length < CODES_PER_NUMBER_PER_HOUR) return { ok: true };
  const oldestCounted = inHour[inHour.length - CODES_PER_NUMBER_PER_HOUR]!;
  return { ok: false, reason: 'number', retryAfterMs: oldestCounted + HOUR_MS - t };
}

/**
 * Failures that cost nothing: the provider clearly refused or was unreachable, so no message
 * left. Every other send counts against the limits, a timeout included (it may have arrived).
 */
export const UNCOUNTED_FAILURES = ['PROVIDER_UNAVAILABLE', 'PROVIDER_REFUSED'] as const;

/** Whether a send that ended with `failure` (null: sent, or still being sent) counts against the limits. */
export function countsAgainstLimits(failure: string | null): boolean {
  return !(UNCOUNTED_FAILURES as readonly string[]).includes(failure ?? '');
}

/** The daily cleanup: unverified codes older than 24 h, verifications older than 30 days. */
export function purgeCutoffs(now: Date): { unverifiedBefore: Date; verifiedBefore: Date } {
  return {
    unverifiedBefore: new Date(now.getTime() - UNVERIFIED_KEPT_MS),
    verifiedBefore: new Date(now.getTime() - VERIFIED_FOR_MS),
  };
}
