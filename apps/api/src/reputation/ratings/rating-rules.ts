/*
 * The rules of the blind ratings (story 18-04), pure: the window, the instant a lone rating is
 * public, the smoothed mean and the counts. The bounds and tags are the API's copy of
 * `packages/shared/src/ratings.ts` (the API's build never compiles that package); the CHECKs of
 * migration `…_ratings` repeat them.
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

export const READER_RATING_TAGS = ['WELL_PACKED', 'ON_TIME', 'AS_DESCRIBED'] as const;
export const SHOP_RATING_TAGS = ['ON_TIME', 'COURTEOUS'] as const;

/** Every tag, in the order counts are listed. */
const TAG_ORDER = ['WELL_PACKED', 'ON_TIME', 'AS_DESCRIBED', 'COURTEOUS'] as const;
export type RatingTagName = (typeof TAG_ORDER)[number];

const DAY = 24 * 60 * 60 * 1000;
/** Publication comes this long after the window's end: no rating accepted at the last second can follow a reading of the other's. */
const PUBLISH_MARGIN_MS = 5 * 60 * 1000;
/** The mean's prior: `PRIOR_MEAN` given `PRIOR_WEIGHT` times. */
const PRIOR_MEAN = 4;
const PRIOR_WEIGHT = 5;

/** The last instant a side may rate. */
export function ratingWindowEnd(handedOverAt: Date): Date {
  return new Date(handedOverAt.getTime() + RATING_RULES.windowDays * DAY);
}

/** Whether an order handed over at `handedOverAt` may be rated at `now`: both ends in. */
export function ratingOpen(handedOverAt: Date | null, now: Date): boolean {
  return handedOverAt !== null && now >= handedOverAt && now <= ratingWindowEnd(handedOverAt);
}

/** When a rating nobody answered becomes public. */
export function publishesAt(handedOverAt: Date): Date {
  return new Date(ratingWindowEnd(handedOverAt).getTime() + PUBLISH_MARGIN_MS);
}

/** (Σ stars + 4 × 5) / (n + 5), to one decimal. Multiplied before the division, so a half rounds up. */
export function smoothedMean(stars: readonly number[]): number {
  const sum = stars.reduce((total, value) => total + value, PRIOR_MEAN * PRIOR_WEIGHT);
  return Math.round((sum * 10) / (stars.length + PRIOR_WEIGHT)) / 10;
}

/** A shop's summary from its readers' latest stars: null below 3 readers. */
export function shopSummary(stars: readonly number[]): { mean: number; raters: number } | null {
  return stars.length < RATING_RULES.showFrom ? null : { mean: smoothedMean(stars), raters: stars.length };
}

/** How many of the rows hold each tag, in the tags' own order, the absent ones left out. */
export function tagCounts(rows: ReadonlyArray<readonly RatingTagName[]>): { tag: RatingTagName; count: number }[] {
  return TAG_ORDER.map((tag) => ({ tag, count: rows.filter((tags) => tags.includes(tag)).length })).filter((entry) => entry.count > 0);
}

/** The text as it is kept: trimmed, runs of spaces made one, at most one blank line in a row. */
export function tidyRatingText(value: string): string {
  return value
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
