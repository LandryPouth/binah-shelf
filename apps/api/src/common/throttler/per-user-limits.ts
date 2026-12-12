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
} as const;

export type PerUserLimitName = keyof typeof PER_USER_LIMITS;

export const PER_USER_LIMIT_NAMES = Object.keys(PER_USER_LIMITS) as PerUserLimitName[];

/** The variable when it is a positive whole number (the e2e suite and load scripts raise it), else the default. */
function limitFrom(variable: string, fallback: number): number {
  const value = Number(process.env[variable]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}
