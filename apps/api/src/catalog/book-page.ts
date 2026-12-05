import { hasStock } from './in-stock-copies.js';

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

/**
 * What the page may show beyond its copy. Rule P5 is about the SHOP (« dernier exemplaire chez
 * cette boutique », « si cette boutique n'en a plus »): its copies of the book are added up, so
 * a used copy sold out beside a new one in stock is not « none left ».
 */
export type WhatThePageMayShow<C extends PageCopy> = {
  /** The shop has one copy of the book left in all, and it is this one. */
  lastCopy: boolean;
  /** Only for the last copy: how many other shops have the book in stock. */
  otherShopsCount?: number;
  /** Only when the shop has none left: other shops' copies in stock, cheapest first. */
  otherCopies?: C[];
  /** Only when this copy is sold out but its shop has another in stock: that one (the cheapest). */
  sameShopCopy?: C;
};

/** Cheapest first, then the oldest, then by id (two copies never tie). */
const cheapestFirst = (a: PageCopy, b: PageCopy) =>
  a.priceXaf - b.priceXaf || a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id);

/**
 * Rule P5 for `copy`, given the book's copies (any shop, any stock; `copy` itself may be among
 * them). The shop's stock of the book is the sum of its copies:
 * - 2 or more: nothing about other shops; if `copy` is sold out, its shop's copy in stock;
 * - 1 (this copy): the last copy, and how many other shops have the book;
 * - 0: other shops' copies in stock, cheapest first, at most 5.
 */
export function whatThePageMayShow<C extends PageCopy>(copy: PageCopy, copies: C[]): WhatThePageMayShow<C> {
  const others = copies.filter((c) => c.id !== copy.id && hasStock(c));
  const sameShop = others.filter((c) => c.storeId === copy.storeId).sort(cheapestFirst);
  const elsewhere = others.filter((c) => c.storeId !== copy.storeId);
  if (copy.quantity === 0 && sameShop[0]) return { lastCopy: false, sameShopCopy: sameShop[0] };
  const shopStock = copy.quantity + sameShop.reduce((sum, c) => sum + c.quantity, 0);
  if (shopStock >= 2) return { lastCopy: false };
  if (shopStock === 1) return { lastCopy: true, otherShopsCount: new Set(elsewhere.map((c) => c.storeId)).size };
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
  const inStock = copies.filter(hasStock).sort(cheapestFirst);
  if (inStock[0]) return inStock[0];
  const lastSoldOut = [...copies].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || a.id.localeCompare(b.id));
  return lastSoldOut[0] ?? null;
}
