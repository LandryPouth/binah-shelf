/**
 * A reader's request (story 11-01): the bounds the API enforces, the same as `REQUEST_RULES` of
 * packages/shared, which the web form keeps to (request-rules.spec.ts checks they agree), and
 * the database's CHECKs (migration 20261213170000).
 */
export const TITLE_MIN = 2;
export const TITLE_MAX = 120;
export const PRICE_MIN_XAF = 100;
export const PRICE_MAX_XAF = 500_000;
export const LIFETIME_DAYS = 60;
const DAY_MS = 24 * 3600_000;

/** When a request posted at `createdAt` closes. */
export function expiryOf(createdAt: Date): Date {
  return new Date(createdAt.getTime() + LIFETIME_DAYS * DAY_MS);
}

/** Trimmed, inner spaces collapsed, as the API stores a title; a blank one is « not given ». */
export function tidyTitle({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const text = value.trim().replace(/\s+/g, ' ');
  return text === '' ? undefined : text;
}

/** The outbox's name for an answer (`Notification.refType`). */
export const ANSWER_REF = 'RequestAnswer';
