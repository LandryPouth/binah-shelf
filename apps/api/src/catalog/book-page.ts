/**
 * Which copy a book page shows, and what it may say of the other shops (rule P5: the page
 * shows only the listing's shop; other shops only for the last copy, or when it has none
 * left). Pure: the service reads the book's copies and hands them here, so the rule is
 * decided by the API, never by a client.
 */

/** What the rule reads of a copy (a listing). */
export type PageCopy = {
  id: string;
  storeId: string;
  priceXaf: number;
  quantity: number;
  createdAt: Date;
  updatedAt: Date;
};

/** At most this many other shops' copies are listed under a sold-out copy. */
export const OTHER_COPIES_MAX = 5;

/** What the page may show beyond its copy: nothing more when it has 2 or more in stock. */
export type WhatThePageMayShow<C extends PageCopy> = {
  lastCopy: boolean;
  /** Only for the last copy: how many other shops have the book in stock. */
  otherShopsCount?: number;
  /** Only for a sold-out copy: other shops' copies in stock, cheapest first. */
  otherCopies?: C[];
};

/** Cheapest first, then the oldest, then by id (two copies never tie). */
const cheapestFirst = (a: PageCopy, b: PageCopy) =>
  a.priceXaf - b.priceXaf || a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);

/**
 * Rule P5 for `copy`, given the book's other copies (any shop, any stock: copies of the same
 * shop and copies out of stock are left out here).
 */
export function whatThePageMayShow<C extends PageCopy>(copy: PageCopy, otherCopies: C[]): WhatThePageMayShow<C> {
  if (copy.quantity >= 2) return { lastCopy: false };
  const elsewhere = otherCopies.filter((c) => c.storeId !== copy.storeId && c.quantity > 0 && c.id !== copy.id);
  if (copy.quantity === 1) return { lastCopy: true, otherShopsCount: new Set(elsewhere.map((c) => c.storeId)).size };
  return { lastCopy: false, otherCopies: [...elsewhere].sort(cheapestFirst).slice(0, OTHER_COPIES_MAX) };
}

/**
 * The copy the page shows: `requestedId` when it is one of `copies` (the book's); otherwise
 * the default one, in stock and cheapest (then the oldest), else the most recently sold out.
 * A stale or foreign id falls back to the default rather than a 404: a shared link to a sold
 * copy still shows the book.
 */
export function chosenCopy<C extends PageCopy>(copies: C[], requestedId: string | undefined): C | null {
  const requested = requestedId === undefined ? undefined : copies.find((c) => c.id === requestedId);
  if (requested) return requested;
  const inStock = copies.filter((c) => c.quantity > 0).sort(cheapestFirst);
  if (inStock[0]) return inStock[0];
  const lastSoldOut = [...copies].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || a.id.localeCompare(b.id));
  return lastSoldOut[0] ?? null;
}
