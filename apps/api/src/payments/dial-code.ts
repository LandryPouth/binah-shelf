import type { ProviderOperationState } from '../generated/prisma/enums.js';

/**
 * The USSD code an Orange payer dials (story 08-02): what may be shown of it, how long, and which
 * screen it gives. Pure. The code is personal data (it may hold a number): never logged, never sent
 * to Sentry or the journal, erased once its operation is final or goes to review.
 */

/** MMGate's `CLIENT_VALIDATION_SEC`: what it is when missing, and never more. */
export const DIAL_SECONDS = 180;
/** A code is never open in the last minute of the reservation: the job must still read the payment. */
export const DIAL_END_BEFORE_HOLD_MS = 60_000;

/**
 * Digits, `*` and `#` only, from a `*` or a `#` to a `#`. Never `**`, `##` or `*#` first: those are
 * the phone's own services (call forwarding), which « Composer » would run.
 */
const CODE = /^(?!\*\*|##|\*#)[*#][0-9*#]{1,62}#$/;

const given = (value: unknown) => value !== undefined && value !== null && value !== '';

/** A code as given, spaces removed; null when it holds anything else. */
function codeOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.replaceAll(' ', '');
  return CODE.test(code) ? code : null;
}

/** The code inside a `tel:` link, percent-decoded once. The link itself never leaves this module. */
function codeOfLink(value: unknown): string | null {
  if (typeof value !== 'string' || !/^tel:/i.test(value)) return null;
  try {
    return codeOf(decodeURIComponent(value.slice(4)));
  } catch {
    return null;
  }
}

/**
 * One code from `USSD_CLIENT`, else from `TEL_URI`. A `USSD_CLIENT` we cannot read, or two readable
 * codes that differ, is no code: a reader must never dial another thing than what was asked.
 */
export function dialCodeOf(ussdClient: unknown, telUri: unknown): string | null {
  const fromLink = codeOfLink(telUri);
  if (!given(ussdClient)) return fromLink;
  const code = codeOf(ussdClient);
  return code !== null && fromLink !== null && code !== fromLink ? null : code;
}

/** `createdAt` (before the call: never more time than Orange gives) + the seconds, 1 minute before the reservation ends at the latest. */
export function dialUntilOf(createdAt: Date, validationSec: number, holdExpiresAt: Date): Date {
  return new Date(Math.min(createdAt.getTime() + validationSec * 1000, holdExpiresAt.getTime() - DIAL_END_BEFORE_HOLD_MS));
}

export const DIAL_STEPS = ['ASKING', 'OPEN', 'OVER', 'NONE'] as const;
export type DialStep = (typeof DIAL_STEPS)[number];

export type Dial = { step: DialStep; code: string | null; secondsLeft: number | null };

const only = (step: DialStep): Dial => ({ step, code: null, secondsLeft: null });

/**
 * What an Orange reader is shown for the operation they wait on, at `now` (the database's clock).
 * `ASKING` until the provider answered: nothing is known of a code yet. Null for an operation that
 * no longer waits for them.
 */
export function dialOf(operation: { state: ProviderOperationState; dialCode: string | null; dialUntil: Date | null }, now: Date): Dial | null {
  if (operation.state === 'SENDING') return only('ASKING');
  if (operation.state !== 'ACCEPTED' && operation.state !== 'PENDING') return null;
  if (!operation.dialCode || !operation.dialUntil) return only('NONE');
  const secondsLeft = Math.floor((operation.dialUntil.getTime() - now.getTime()) / 1000);
  return secondsLeft > 0 ? { step: 'OPEN', code: operation.dialCode, secondsLeft } : only('OVER');
}
