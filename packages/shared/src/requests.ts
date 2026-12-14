/**
 * A reader's request for a book they cannot find (story 11-01), one source for the web form that
 * stays inside these rules and the API that enforces them (`apps/api/src/requests/request-rules.ts`;
 * the API's build does not compile this package, its request-rules.spec.ts checks they agree).
 */
export const REQUEST_RULES = {
  /** The title, trimmed, counted in characters (code points, as the database counts). */
  titleMin: 2,
  titleMax: 120,
  /** A shop's « Je l'ai » price, whole francs (the same bounds as a copy's price). */
  priceMin: 100,
  priceMax: 500_000,
  /** A request stays open this many days after it is posted. */
  lifetimeDays: 60,
} as const;
