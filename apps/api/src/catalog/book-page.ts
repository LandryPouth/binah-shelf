/**
 * What the book page says of its offers (story 04-09, rule P5 rewritten by the owner on
 * 05/12/2026: the page lists every offer in stock of the book, each with its shop). Pure: the
 * service reads the offers through the catalog's seam (`bookOffers`, already in stock and
 * ordered) and hands them here.
 */

/** What these rules read of an offer. */
export type PageOffer = { storeId: string; priceXaf: number; editionId: string };

/**
 * The page's language (story 15-11): that of every offer, null when they differ or one has none;
 * with no offer, that of the printing shown.
 */
export function languageOfThePage(offers: Array<{ language: string | null }>, shown: string | null): string | null {
  const [first] = offers;
  if (!first) return shown;
  return offers.every((o) => o.language === first.language) ? first.language : null;
}

/**
 * « 3 boutiques · 2 500 – 7 500 F » (story 16-01): how many shops have the book in stock, and its
 * lowest and highest offer prices (both null with none). A shop with two copies counts once; the
 * range spans both copies.
 */
export function offerSummary(offers: PageOffer[]): { shopsCount: number; minPriceXaf: number | null; maxPriceXaf: number | null } {
  const prices = offers.map((o) => o.priceXaf);
  return {
    shopsCount: new Set(offers.map((o) => o.storeId)).size,
    minPriceXaf: prices.length ? Math.min(...prices) : null,
    maxPriceXaf: prices.length ? Math.max(...prices) : null,
  };
}

/**
 * Where the page names an edition (story 04-01): the edition whose details the page lists, when
 * every offer is of that one edition (with no offer, the work's only edition); otherwise
 * `undefined`, the details list holds only the work's fields and each offer is labelled with its
 * own edition (`labelled`).
 */
export function editionOfThePage(offers: PageOffer[], editionIds: string[]): { shown?: string; labelled: boolean } {
  const among = new Set(offers.map((o) => o.editionId));
  if (among.size > 1) return { labelled: true };
  const [only] = offers.length ? [...among] : editionIds.length === 1 ? editionIds : [];
  return { shown: only, labelled: false };
}
