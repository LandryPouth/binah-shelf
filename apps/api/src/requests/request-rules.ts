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
/** Story 11-04: « Auteur », « Édition, ISBN ou précision », « Budget max FCFA ». */
export const AUTHOR_MAX = 80;
export const DETAILS_MAX = 160;
export const BUDGET_MIN_XAF = 500;
export const BUDGET_MAX_XAF = 200_000;
/** Open requests a reader may have at once (owner decision 7 of epic 11). */
export const OPEN_MAX = 10;
/** A page of the public list. */
export const REQUEST_PAGE_MAX = 20;
/** The owner's reason to hide a request (story 11-04), for the journal. */
export const HIDE_REASON_MIN = 3;
export const HIDE_REASON_MAX = 500;
const DAY_MS = 24 * 3600_000;

/** A found request stays on « Trouvés » this long after it was found, then the daily sweep closes it (story 11-04 review). */
export const FOUND_SHOWN_DAYS = LIFETIME_DAYS;

/** Found before this, a request has left « Trouvés » (and the daily sweep closes it). */
export function foundShownSince(now: Date): Date {
  return new Date(now.getTime() - FOUND_SHOWN_DAYS * DAY_MS);
}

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
/** The outbox's name for a request found (story 11-04): the request itself. */
export const REQUEST_REF = 'BookRequest';

/** « État accepté » (story 11-04). */
export type AcceptedCondition = 'NEW_ONLY' | 'USED' | 'ANY';
/** A copy's condition, as `BookCondition`. */
export type CopyCondition = 'NEW' | 'LIKE_NEW' | 'VERY_GOOD' | 'GOOD' | 'ACCEPTABLE';

/**
 * Whether a copy in `condition` suits a request that accepts `accepted`: « Neuf seulement » a new
 * copy only, « Occasion » a second-hand one only (Assumption (owner absent 13/12): any condition but
 * NEW, the reader asked for a used copy), « Peu importe » any.
 */
export function conditionFits(accepted: AcceptedCondition, condition: CopyCondition): boolean {
  if (accepted === 'ANY') return true;
  return accepted === 'NEW_ONLY' ? condition === 'NEW' : condition !== 'NEW';
}

/** Whether `offer` answers `request`: its city, a condition it accepts, within its budget (none: any price). */
export function offerFits(
  request: { city: string; acceptedCondition: AcceptedCondition; budgetXaf: number | null },
  offer: { city: string; condition: CopyCondition; priceXaf: number },
): boolean {
  return offer.city === request.city && conditionFits(request.acceptedCondition, offer.condition) && (request.budgetXaf === null || offer.priceXaf <= request.budgetXaf);
}

/** Trimmed, inner spaces collapsed; blank is « not given » (null, so an edit can clear it). */
export function tidyOptional({ value }: { value: unknown }): unknown {
  const tidy = value === null ? '' : tidyTitle({ value });
  return tidy === '' ? undefined : tidy;
}
