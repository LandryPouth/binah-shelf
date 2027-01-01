import type { ApiClient, BookPage, DiscoverBook } from "@binah/openapi-client";
import { api } from "./api";
import { DISCOVER_FETCH_TIMEOUT_MS, DISCOVER_REVALIDATE_S, type DiscoverAnswer } from "./discover";
import { realCover } from "./kept-covers";
import type { Locale } from "./locale";

type Offer = BookPage["offers"][number];
/** One book and its offers in one language, one per shop, from the cheapest. */
export type PriceComparison = { slug: string; title: string; author: string; cover: string; offers: Offer[]; other: { slug: string; title: string; author: string; cover: string; priceXaf: number } };

/** How many shops make a comparison worth showing. */
const MIN_SHOPS = 3;

/** The books that may be compared: a real cover and enough shops; a novel first, then the most shops. */
export function comparable(answer: DiscoverAnswer): DiscoverBook[] {
  if (!answer.ok) return [];
  const novels = new Set(answer.data.rayons.find(({ rayon }) => rayon === "ROMANS")?.books.map(({ slug }) => slug));
  const books = new Map([...answer.data.rayons.flatMap((rayon) => rayon.books), ...answer.data.popular].map((book) => [book.slug, book]));
  return [...books.values()]
    .filter((book) => book.shopsCount >= MIN_SHOPS && realCover(book))
    .sort((a, b) => Number(novels.has(b.slug)) - Number(novels.has(a.slug)) || b.shopsCount - a.shopsCount);
}

/** Each shop's cheapest copy in the language most shops have: copies in two languages are not the same book to read. */
export function offersToCompare(offers: Offer[]): Offer[] {
  const languages = new Map<string | null, Map<string, Offer>>();
  for (const offer of offers) {
    const shops = languages.get(offer.language) ?? new Map<string, Offer>();
    const kept = shops.get(offer.store.slug);
    if (!kept || offer.priceXaf < kept.priceXaf) shops.set(offer.store.slug, offer);
    languages.set(offer.language, shops);
  }
  const most = [...languages.values()].sort((a, b) => b.size - a.size)[0];
  return most ? [...most.values()].sort((a, b) => a.priceXaf - b.priceXaf) : [];
}

/**
 * What the saving buys: another book of the shelves, its real cover known, at most at that price. A novel
 * first, then the dearest: the one that comes closest to the money kept.
 */
export function boughtWith(saved: number, besides: string, answer: DiscoverAnswer): DiscoverBook | null {
  if (!answer.ok) return null;
  const { rayons, popular } = answer.data;
  const novels = new Set(rayons.find(({ rayon }) => rayon === "ROMANS")?.books.map(({ slug }) => slug));
  return (
    [...rayons.flatMap((rayon) => rayon.books), ...popular]
      .filter((book) => book.slug !== besides && book.minPriceXaf <= saved && realCover(book))
      .sort((a, b) => Number(novels.has(b.slug)) - Number(novels.has(a.slug)) || b.minPriceXaf - a.minPriceXaf)[0] ?? null
  );
}

/**
 * The home's price comparison: real offers of a real book, and the other book its cheapest copy leaves the
 * money for. Asked without the visitor's cookies and shared for 60 s like the shelves. `null` when no book has
 * enough shops, the saving buys nothing or the API fails: the section is then left out, the page sells
 * without it.
 */
export async function getPriceComparison(answer: Promise<DiscoverAnswer>, lang: Locale, client: ApiClient = api): Promise<PriceComparison | null> {
  const shelves = await answer;
  for (const book of comparable(shelves).slice(0, 2)) {
    try {
      const { data } = await client.GET("/v1/books/{slug}", {
        params: { path: { slug: book.slug }, header: { "accept-language": lang } },
        next: { revalidate: DISCOVER_REVALIDATE_S },
        signal: AbortSignal.timeout(DISCOVER_FETCH_TIMEOUT_MS),
      });
      const offers = data ? offersToCompare(data.offers) : [];
      if (offers.length < MIN_SHOPS) continue;
      const other = boughtWith(offers.at(-1)!.priceXaf - offers[0]!.priceXaf, book.slug, shelves);
      if (other)
        return {
          slug: book.slug,
          title: book.title,
          author: book.author,
          cover: realCover(book)!,
          offers,
          other: { slug: other.slug, title: other.title, author: other.author, cover: realCover(other)!, priceXaf: other.minPriceXaf },
        };
    } catch {
      return null;
    }
  }
  return null;
}
