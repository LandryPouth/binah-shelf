import type { ApiClient, HomeData, HomeStore } from "@binah/openapi-client";
import { api } from "./api";
import { DISCOVER_FETCH_TIMEOUT_MS, DISCOVER_REVALIDATE_S } from "./discover";
import { realCover } from "./kept-covers";
import type { Locale } from "./locale";

/** A book in a shop's window, at the price that shop asks; `cover` null: the page draws one. */
export type WindowBook = { slug: string; title: string; author: string; cover: string | null; priceXaf: number };
export type ShopWindow = HomeStore & { books: WindowBook[] };

/** Books a window holds. */
export const IN_WINDOW = 4;
/** Below this many real covers, books without one fill the window. */
const ENOUGH = 3;

/**
 * The home's shops, each with books it really sells (`GET /v1/search?store=`), asked without the visitor's
 * cookies and shared for 60 s. Books whose cover we have; a small
 * shop's others complete its window. A shop whose books cannot be read keeps its
 * place with an empty window: the page draws one. `null`: the home's own call failed.
 */
export async function getShopWindows(home: Promise<HomeData | null>, lang: Locale, client: ApiClient = api): Promise<ShopWindow[] | null> {
  const stores = (await home)?.stores;
  if (!stores) return null;
  return Promise.all(stores.map(async (store) => ({ ...store, books: await windowBooks(store.slug, lang, client) })));
}

async function windowBooks(store: string, lang: Locale, client: ApiClient): Promise<WindowBook[]> {
  try {
    const { data } = await client.GET("/v1/search", {
      params: { query: { store, lang } },
      next: { revalidate: DISCOVER_REVALIDATE_S },
      signal: AbortSignal.timeout(DISCOVER_FETCH_TIMEOUT_MS),
    });
    const books = (data?.items ?? []).map((book) => ({ slug: book.slug, title: book.title, author: book.author, cover: realCover(book), priceXaf: book.minPriceXaf }));
    const covered = books.filter(({ cover }) => cover).slice(0, IN_WINDOW);
    return covered.length >= ENOUGH ? covered : [...covered, ...books.filter(({ cover }) => !cover)].slice(0, ENOUGH);
  } catch {
    return [];
  }
}
