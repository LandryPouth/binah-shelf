/**
 * « Les avis à l'aveugle » (story 18-04): the tags each side may give and the bounds, as the API
 * checks them (`apps/api/src/reputation/ratings/rating-rules.ts`; `rating-rules.spec.ts` holds them
 * equal). The text is trimmed and its spaces tidied before it is counted, in code points.
 */
export const RATING_RULES = {
  starsMin: 1,
  starsMax: 5,
  /** The reader's comment and the shop's answer. */
  textMax: 500,
  /** The owner's reason for hiding a comment. */
  hideReasonMin: 5,
  hideReasonMax: 300,
  /** A side rates within this many days of the handover. */
  windowDays: 7,
  /** A shop's stars and tags show from this many readers; a reader's tags from this many shops. */
  showFrom: 3,
} as const;

/** What a reader may tick about the shop. */
export const READER_RATING_TAGS = ["WELL_PACKED", "ON_TIME", "AS_DESCRIBED"] as const;
/** What a shop may tick about the reader, at least one. */
export const SHOP_RATING_TAGS = ["ON_TIME", "COURTEOUS"] as const;

export type ReaderRatingTag = (typeof READER_RATING_TAGS)[number];
export type ShopRatingTag = (typeof SHOP_RATING_TAGS)[number];
export type RatingTagName = ReaderRatingTag | ShopRatingTag;

/** The text as the API keeps it: trimmed, runs of spaces made one (line breaks kept). */
export function tidyRatingText(value: string): string {
  return value
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
