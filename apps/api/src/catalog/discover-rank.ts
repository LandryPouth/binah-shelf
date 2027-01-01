import type { Rayon } from '../generated/prisma/enums.js';

/** How many books « Les plus demandés » shows (story 16-03). */
export const POPULAR_MAX = 12;
/** How many books a rayon's shelf shows. */
export const RAYON_SHELF_MAX = 6;
/** Distinct buyers over the window from which a book is « Très demandé ». */
export const MUCH_ASKED_BUYERS = 2;
/** Days after its first public copy during which a book is « Nouveau ». */
export const NEW_DAYS = 14;
/** Shops in stock from which a book is « Dans N boutiques ». */
export const MANY_SHOPS = 2;
/** The window the buyers are counted over, in days. */
export const BUYERS_WINDOW_DAYS = 30;

/** The rayons in the chips' order (`Rayon` enum order, `rayon-chips.tsx`). */
export const RAYON_ORDER: readonly Rayon[] = ['ROMANS', 'SCOLAIRE', 'JEUNESSE', 'BUSINESS', 'BD_MANGAS', 'RELIGION', 'ESSAIS'];

export type DiscoverBadge = 'MUCH_ASKED' | 'NEW' | 'MANY_SHOPS';

/** A book in stock and its signals: counts only, never who bought. */
export type DiscoverRow = {
  /** The work (story 15-14): the id of its oldest printing. */
  workId: string;
  slug: string;
  rayon: Rayon;
  /** Distinct buyers of paid orders over the window. */
  buyers: number;
  /** Shops with it in stock (approved shops only). */
  shopsCount: number;
  /** When its first copy was published (in an approved shop). */
  firstAt: Date;
};

export type RankedBook = DiscoverRow & { badge: DiscoverBadge | null };

/** One badge at most, by precedence: much asked, then new, then in many shops (story 16-03). */
export function badgeOf(row: DiscoverRow, now: Date): DiscoverBadge | null {
  if (row.buyers >= MUCH_ASKED_BUYERS) return 'MUCH_ASKED';
  if (now.getTime() - row.firstAt.getTime() <= NEW_DAYS * 86_400_000) return 'NEW';
  if (row.shopsCount >= MANY_SHOPS) return 'MANY_SHOPS';
  return null;
}

const bySlug = (a: DiscoverRow, b: DiscoverRow) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
const newestFirst = (a: DiscoverRow, b: DiscoverRow) => b.firstAt.getTime() - a.firstAt.getTime();

/** Buyers that count: below `MUCH_ASKED_BUYERS`, none, so a single sale never shows (story 16-03). */
const countedBuyers = (row: DiscoverRow) => (row.buyers >= MUCH_ASKED_BUYERS ? row.buyers : 0);

/** Counted buyers, then shops in stock, then the newest first copy, then the slug: a total order. */
const popularOrder = (a: DiscoverRow, b: DiscoverRow) =>
  countedBuyers(b) - countedBuyers(a) || b.shopsCount - a.shopsCount || newestFirst(a, b) || bySlug(a, b);

/** Shops in stock, then the most recent arrival, then the slug. */
const rayonOrder = (a: DiscoverRow, b: DiscoverRow) => b.shopsCount - a.shopsCount || newestFirst(a, b) || bySlug(a, b);

/**
 * The idle search page's shelves from the books in stock (story 16-03): « Les plus demandés »
 * (at most 12) and one shelf per rayon that has books (at most 6, rayons in the chips' order),
 * each book with its badge. Pure: the service reads the rows, this decides.
 */
export function rankDiscover(rows: readonly DiscoverRow[], now: Date): { popular: RankedBook[]; rayons: { rayon: Rayon; books: RankedBook[] }[] } {
  const ranked = (list: DiscoverRow[]) => list.map((row) => ({ ...row, badge: badgeOf(row, now) }));
  const popular = ranked([...rows].sort(popularOrder).slice(0, POPULAR_MAX));
  const rayons = RAYON_ORDER.map((rayon) => ({
    rayon,
    books: ranked(rows.filter((row) => row.rayon === rayon).sort(rayonOrder).slice(0, RAYON_SHELF_MAX)),
  })).filter((shelf) => shelf.books.length > 0);
  return { popular, rayons };
}
