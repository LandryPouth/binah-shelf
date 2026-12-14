/**
 * A reader's request for a book they cannot find (story 11-01), one source for the web form that
 * stays inside these rules (story 11-09: no budget, and no typed price: a shop answers with a copy on sale) and the API that enforces them (`apps/api/src/requests/request-rules.ts`;
 * the API's build does not compile this package, its request-rules.spec.ts checks they agree).
 */
export const REQUEST_RULES = {
  /** The title, trimmed, counted in characters (code points, as the database counts). */
  titleMin: 2,
  titleMax: 120,
  /** A request stays open this many days after it is posted. */
  lifetimeDays: 60,
  /** Story 11-04: « Auteur », « Édition, ISBN ou précision », counted in characters. */
  authorMax: 80,
  detailsMax: 160,
  /** Open requests a reader may have at once. */
  openMax: 10,
} as const;
