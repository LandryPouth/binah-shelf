import type { InStockOffer } from '../catalog/public/index.js';

/**
 * A reader's request (story 11-01): the bounds the API enforces, the same as `REQUEST_RULES` of
 * packages/shared, which the web form keeps to (request-rules.spec.ts checks they agree), and
 * the database's CHECKs (migration 20261213170000).
 */
export const TITLE_MIN = 2;
export const TITLE_MAX = 120;
export const LIFETIME_DAYS = 60;
/** Story 11-04: « Auteur », « Édition, ISBN ou précision » (story 11-09: no budget any more). */
export const AUTHOR_MAX = 80;
export const DETAILS_MAX = 160;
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

/** Whether `offer` answers `request`: its city and a condition it accepts (story 11-09: no budget, any price). */
export function offerFits(
  request: { city: string; acceptedCondition: AcceptedCondition },
  offer: { city: string; condition: CopyCondition },
): boolean {
  return (
    offer.city === request.city &&
    conditionFits(request.acceptedCondition, offer.condition)
  );
}

/** Trimmed, inner spaces collapsed; blank is « not given » (null, so an edit can clear it). */
export function tidyOptional({ value }: { value: unknown }): unknown {
  const tidy = value === null ? '' : tidyTitle({ value });
  return tidy === '' ? undefined : tidy;
}

/** The shop's tabs on « Demandes » (story 11-05). */
export const SELLER_TABS = ['popular', 'mine-shelves', 'school', 'answered'] as const;
export type SellerTab = (typeof SELLER_TABS)[number];

/** « Disponible » of an answer of story 11-05, as `AnswerAvailability`: still read on the answers of before (story 11-09 writes none). */
export type Availability = 'IN_SHOP' | 'ORDER_7_DAYS' | 'ORDER_15_DAYS';

/** What the reader's WhatsApp says of an answer's condition and availability (story 11-05), per language. */
export const ANSWER_WORDS = {
  fr: {
    condition: { NEW: 'Neuf', LIKE_NEW: 'Comme neuf', VERY_GOOD: 'Très bon état', GOOD: 'Bon état', ACCEPTABLE: 'Acceptable' },
    availability: { IN_SHOP: 'En rayon', ORDER_7_DAYS: 'Sur commande, sous 7 jours', ORDER_15_DAYS: 'Sur commande, sous 15 jours' },
  },
  en: {
    condition: { NEW: 'New', LIKE_NEW: 'Like new', VERY_GOOD: 'Very good', GOOD: 'Good', ACCEPTABLE: 'Acceptable' },
    availability: { IN_SHOP: 'In the shop', ORDER_7_DAYS: 'On order, within 7 days', ORDER_15_DAYS: 'On order, within 15 days' },
  },
} as const satisfies Record<'fr' | 'en', { condition: Record<CopyCondition, string>; availability: Record<Availability, string> }>;

/** The lowest price a suggestion gives (a copy's own lowest price). */
const SUGGESTED_MIN_XAF = 100;

/**
 * The price the studio opens with after « Je l'ai » (stories 11-05, 11-09): the median of the
 * book's offers in stock (the mean of the two middle ones for an even count), rounded down to
 * 100 F; null with none (an empty field). Never derived from a budget (11-09). A hint only.
 */
export function suggestedPrice(offerPrices: readonly number[]): number | null {
  const sorted = [...offerPrices].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length === 0) return null;
  const median =
    sorted.length % 2
      ? sorted[middle]!
      : (sorted[middle - 1]! + sorted[middle]!) / 2;
  return Math.max(SUGGESTED_MIN_XAF, Math.floor(median / 100) * 100);
}

/** What a found request snapshots of the offers that fit, for « Trouvé chez … »; read live by the lists too (story 11-09 review). */
export function foundFacts(fitting: InStockOffer[]) {
  const cheapest = fitting.reduce((low, offer) => (offer.priceXaf < low.priceXaf ? offer : low));
  const shops = new Set(fitting.map((offer) => offer.storeId)).size;
  return {
    foundShops: shops,
    foundPriceXaf: cheapest.priceXaf,
    foundShopName: shops === 1 ? cheapest.storeName : null,
    foundCondition: shops === 1 ? cheapest.condition : null,
    // Story 15-12: the printings it was found with (`FOUND_WITH_ANOTHER_WORK`).
    foundBookIds: [...new Set(fitting.map((offer) => offer.bookId))],
  };
}
