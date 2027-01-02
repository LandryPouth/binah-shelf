/**
 * Per-account limits (story 14-03): counted by the signed-in account, whatever address it
 * comes from, so a bot changing IP cannot hold the last copies in a loop. Raise one here (or
 * with its variable, read on every request) and nowhere else. Each name is one bucket per
 * account: every route that names it counts into the same bucket.
 */
export const PER_USER_LIMITS = {
  /**
   * Cart writes (`PUT /v1/cart/items/:listingId`, both deletes): 30 a minute. A reader filling a
   * cart by hand stays far below; a script adding and removing a copy to keep it from others
   * does not.
   */
  perUserCart: { ttl: 60_000, limit: () => limitFrom('CART_ACCOUNT_LIMIT', 30) },
  /**
   * Order attempts (`POST /v1/orders`): 5 a minute. Every attempt counts, refused ones too (a
   * bot probing which copies are left gets no more tries than one that orders).
   */
  perUserOrderMinute: { ttl: 60_000, limit: () => limitFrom('ORDER_ACCOUNT_LIMIT_MINUTE', 5) },
  /**
   * Order attempts, and 20 an hour: a bot holding stock works over hours, a reader places a
   * few orders a day.
   */
  perUserOrderHour: { ttl: 3_600_000, limit: () => limitFrom('ORDER_ACCOUNT_LIMIT_HOUR', 20) },
  /** Listing creation (`POST /v1/seller/listings`): 30 a minute, above a seller entering a pile of books. */
  perUserListing: { ttl: 60_000, limit: () => limitFrom('LISTING_ACCOUNT_LIMIT', 30) },
  /** « On cherche… » (`POST /v1/requests`, story 11-01): 10 a minute, above a reader asking for a few books at once. */
  perUserRequest: { ttl: 60_000, limit: () => limitFrom('REQUEST_ACCOUNT_LIMIT', 10) },
  /** « Signaler » (`POST /v1/seller/requests/{id}/report`, story 11-05 review): 10 a minute, its own bucket. */
  perUserRequestReport: { ttl: 60_000, limit: () => limitFrom('REQUEST_REPORT_ACCOUNT_LIMIT', 10) },
  /** « moi aussi » (`POST|DELETE /v1/requests/{id}/support`, story 11-04): 60 a minute, above a reader going down the list. */
  perUserSupport: { ttl: 60_000, limit: () => limitFrom('REQUEST_SUPPORT_ACCOUNT_LIMIT', 60) },
  /**
   * Ideas (`POST /v1/ideas`, story 10-01): 5 a day (24 h). Every attempt counts, refused ones too;
   * the web shows the 429 as « 5 idées par jour » (`ideas.errors.IDEA_LIMIT`).
   */
  perUserIdea: { ttl: 86_400_000, limit: () => limitFrom('IDEA_ACCOUNT_LIMIT', 5) },
  /**
   * « Signaler » a copy (`POST /v1/listings/{id}/reports`, story 10-05): 10 a day (24 h). Every
   * attempt counts, refused ones too; the web shows the 429 as « 10 signalements par jour »
   * (`book.report.errors.REPORT_LIMIT`).
   */
  perUserReport: { ttl: 86_400_000, limit: () => limitFrom('REPORT_ACCOUNT_LIMIT', 10) },
  /**
   * Cover lookups (`GET /v1/seller/editions/cover`, story 15-01 review P2-2): 10 a minute. A seller
   * typing ISBNs stays below; one account cannot drain the process's 15 a minute for every other
   * seller, nor fill Cloudinary by walking ISBNs.
   */
  perUserCoverLookup: { ttl: 60_000, limit: () => limitFrom('COVER_ACCOUNT_LIMIT', 10) },
  /**
   * The studio asking where a cover stands (`GET /v1/seller/editions/cover/state`) and showing a held
   * one (`…/cover/preview`, story 15-08): 30 a minute. The studio polls every 4 s while the step is
   * open (15 a minute); neither route ever calls Open Library nor queues a fetch.
   */
  perUserCoverState: { ttl: 60_000, limit: () => limitFrom('COVER_STATE_ACCOUNT_LIMIT', 30) },
  /**
   * Second-factor setups (`POST /v1/me/second-factor/setup`, story 10-07 review 5): 5 in 15
   * minutes. Each setup replaces the pending secret: someone holding the password must not call
   * it in a loop to void the QR code the owner just scanned.
   */
  perUserSecondFactorSetup: { ttl: 900_000, limit: () => limitFrom('SECOND_FACTOR_SETUP_ACCOUNT_LIMIT', 5) },
  /**
   * Handover codes typed (`POST /v1/seller/orders/{ref}/handover`, story 09-01): 20 a minute. A shop
   * handing parcels over stays far below; the order's own lock (5 wrong in 15 min) is the guard
   * against guessing one code, this one against walking many orders.
   */
  perUserHandover: { ttl: 60_000, limit: () => limitFrom('HANDOVER_ACCOUNT_LIMIT', 20) },
  /**
   * New handover codes asked (`POST /v1/orders/{ref}/handover-code/renew`, story 09-03): 10 a minute.
   * Each order takes 3 at most; this one keeps a script from walking the reader's orders.
   */
  perUserHandoverRenew: { ttl: 60_000, limit: () => limitFrom('HANDOVER_RENEW_ACCOUNT_LIMIT', 10) },
  /**
   * Studio draft saves (`PATCH /v1/seller/drafts/:id`, story 15-06): 120 a minute. The studio sends
   * 800 ms after the last keystroke and on each step change, so a seller typing without a pause
   * stays near 75; a script writing in a loop does not.
   */
  perUserDraftSave: { ttl: 60_000, limit: () => limitFrom('DRAFT_SAVE_ACCOUNT_LIMIT', 120) },
  /**
   * « Vos goûts » (`PUT /v1/me/tastes`, story 11-07): 30 a minute. A reader trying chips and
   * pressing « Mettre à jour » stays far below; each save also recomputes their picks.
   */
  perUserTastes: { ttl: 60_000, limit: () => limitFrom('TASTES_ACCOUNT_LIMIT', 30) },
  /**
   * Book pages opened (`POST /v1/me/views`, story 11-07): 300 a day (24 h), above a reader
   * flicking through books all day. One row per book and day is written, so one account writes at
   * most 300 rows a day, never ~170k by walking slugs (review 11-07 round 4). The web sends it as
   * a beacon: a refused view is simply not counted.
   */
  perUserView: { ttl: 86_400_000, limit: () => limitFrom('VIEW_ACCOUNT_LIMIT', 300) },
  /**
   * Lookups by ISBN (`GET /v1/seller/editions/by-isbn`, story 15-07): 10 a minute, as the cover's.
   * One account cannot drain the process's Open Library budget for every other seller.
   */
  perUserIsbnLookup: { ttl: 60_000, limit: () => limitFrom('ISBN_LOOKUP_ACCOUNT_LIMIT', 10) },
  /**
   * The ISBN completing as the seller types (`GET /v1/seller/editions/isbn-prefix`, story 15-09): 120 a
   * minute. The studio asks 200 ms after the last keystroke, one per digit typed fast; a script walking
   * the catalogue's ISBNs does not stay below. Past it the studio shows nothing.
   */
  perUserIsbnPrefix: { ttl: 60_000, limit: () => limitFrom('ISBN_PREFIX_ACCOUNT_LIMIT', 120) },
  /** « Signaler une erreur » (`POST /v1/seller/isbn-facts/:isbn/reports`, story 15-07): 10 a day, the guichet stays readable. */
  perUserFactsReport: { ttl: 86_400_000, limit: () => limitFrom('FACTS_REPORT_ACCOUNT_LIMIT', 10) },
  /**
   * A dispute's writes (`POST /v1/orders/{ref}/dispute…`, `POST /v1/seller/orders/{ref}/dispute…`,
   * story 09-04): 20 an hour. A party opening, answering and settling a dispute writes a handful;
   * the thread is a record, not a chat (WhatsApp stays the conversation).
   */
  perUserDispute: { ttl: 3_600_000, limit: () => limitFrom('DISPUTE_ACCOUNT_LIMIT', 20) },
  /**
   * « Payer » (`POST /v1/orders/{ref}/payments`, story 08-01): 10 an hour. A reader pays once, retries
   * a refused payment a few times; each call may ask the operator to push a request to a phone, so a
   * script must not ring a number in a loop.
   */
  perUserPayment: { ttl: 3_600_000, limit: () => limitFrom('PAYMENT_ACCOUNT_LIMIT', 10) },
  /**
   * « Versements » writes (story 08-05): 30 an hour. A seller types a number, its code and an answer;
   * the codes have their own limits (3 an hour an account), this bounds the rest.
   */
  perUserPayoutNumber: { ttl: 3_600_000, limit: () => limitFrom('PAYOUT_NUMBER_ACCOUNT_LIMIT', 30) },
  /**
   * Ratings sent and answers to them (story 18-04: `POST …/rating`, `POST /v1/seller/ratings/{id}/reply`):
   * 20 an hour, refused calls counted too, far above a shop rating the day's handovers one by one.
   */
  perUserRating: { ttl: 3_600_000, limit: () => limitFrom('RATING_ACCOUNT_LIMIT', 20) },
} as const;

/**
 * « Versements » cancels (story 08-05, review 2): 30 an hour, apart from the other writes, so that
 * using those up never stops the safety cancel. Counted by `PayoutCancelLimit` only when there is a
 * number to drop, so an unknown or stale id uses none of it.
 */
export const PAYOUT_CANCEL_LIMIT = { ttl: 3_600_000, limit: () => limitFrom('PAYOUT_CANCEL_ACCOUNT_LIMIT', 30) } as const;

/**
 * Cancels of ids with nothing to drop (review 3): 300 an hour, ten times the real cancels. A script
 * looping on them stops taking the shop's lock; a cancel that has a number to drop is never refused
 * by this one.
 */
export const PAYOUT_CANCEL_MISS_LIMIT = { ttl: 3_600_000, limit: () => limitFrom('PAYOUT_CANCEL_MISS_ACCOUNT_LIMIT', 300) } as const;

/**
 * Payment requests to one number, whatever the account (story 08-01): 5 an hour, retries included.
 * The number is typed by the reader and may be anybody's: several accounts must not ring a
 * stranger's phone in a loop. Counted by `PayingNumberLimit` when a request leaves, never on a replay.
 */
export const PAYING_NUMBER_LIMIT = { ttl: 3_600_000, limit: () => limitFrom('PAYMENT_NUMBER_LIMIT', 5) } as const;
/** Of those, how many from one account: below the number's own, so one account never uses them all. */
export const PAYING_NUMBER_ACCOUNT_LIMIT = 3;

export type PerUserLimitName = keyof typeof PER_USER_LIMITS;

export const PER_USER_LIMIT_NAMES = Object.keys(PER_USER_LIMITS) as PerUserLimitName[];

/** The variables that raise a per-account limit: for the e2e suite and load scripts only. */
export const PER_USER_LIMIT_VARIABLES = [
  'CART_ACCOUNT_LIMIT',
  'ORDER_ACCOUNT_LIMIT_MINUTE',
  'ORDER_ACCOUNT_LIMIT_HOUR',
  'LISTING_ACCOUNT_LIMIT',
  'REQUEST_ACCOUNT_LIMIT',
  'REQUEST_REPORT_ACCOUNT_LIMIT',
  'REQUEST_SUPPORT_ACCOUNT_LIMIT',
  'IDEA_ACCOUNT_LIMIT',
  'REPORT_ACCOUNT_LIMIT',
  'COVER_ACCOUNT_LIMIT',
  'COVER_STATE_ACCOUNT_LIMIT',
  'SECOND_FACTOR_SETUP_ACCOUNT_LIMIT',
  'HANDOVER_ACCOUNT_LIMIT',
  'HANDOVER_RENEW_ACCOUNT_LIMIT',
  'DRAFT_SAVE_ACCOUNT_LIMIT',
  'TASTES_ACCOUNT_LIMIT',
  'VIEW_ACCOUNT_LIMIT',
  'ISBN_LOOKUP_ACCOUNT_LIMIT',
  'ISBN_PREFIX_ACCOUNT_LIMIT',
  'FACTS_REPORT_ACCOUNT_LIMIT',
  'DISPUTE_ACCOUNT_LIMIT',
  'PAYMENT_ACCOUNT_LIMIT',
  'PAYMENT_NUMBER_LIMIT',
  'PAYOUT_NUMBER_ACCOUNT_LIMIT',
  'PAYOUT_CANCEL_ACCOUNT_LIMIT',
  'PAYOUT_CANCEL_MISS_ACCOUNT_LIMIT',
  'RATING_ACCOUNT_LIMIT',
] as const;

/**
 * Whether the raising variables are honoured: only in development and test. An unset `NODE_ENV`
 * counts as production, as everywhere in the API (`phone-verification/code-rules.ts`; `start:prod`
 * sets none) — review 14-03 round 2.
 */
function overridesAllowed(env: NodeJS.ProcessEnv): boolean {
  return env.NODE_ENV === 'development' || env.NODE_ENV === 'test';
}

/**
 * The raising variables set outside development and test, where they are ignored (review 14-03
 * round 1: a variable copied from a load-test setup would otherwise remove the protection without
 * a word). The app logs them once at startup.
 */
export function ignoredLimitOverrides(env: NodeJS.ProcessEnv = process.env): string[] {
  if (overridesAllowed(env)) return [];
  return PER_USER_LIMIT_VARIABLES.filter((variable) => env[variable] !== undefined && env[variable] !== '');
}

/**
 * The variable when it is a positive whole number (the e2e suite and load scripts raise it), else
 * the default. Only in development and test: elsewhere (production, or `NODE_ENV` unset) the limits
 * the spec names always hold.
 */
export function limitFrom(variable: string, fallback: number, env: NodeJS.ProcessEnv = process.env): number {
  if (!overridesAllowed(env)) return fallback;
  const value = Number(env[variable]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}
