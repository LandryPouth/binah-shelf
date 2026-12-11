import type { ApiClient } from "@binah/openapi-client";
import type { MetadataRoute } from "next";
import { LOCALES } from "./locale";
import { routes } from "./navigation";
import { localeUrl, type SeoEnv } from "./seo";
import { bookHref } from "./search";
import { storeHref } from "./stores";

/** How long `/sitemap.xml` is kept before it is read again (story 14-06): a book or shop published since appears within the hour. */
export const SITEMAP_REVALIDATE_S = 3600;

/**
 * At most this many books and shops (story 14-06). A sitemap file holds 50 000 addresses; each
 * page is listed in both languages: 2 × (20 000 + 2 000) + the static pages stays under. Past
 * it, split with `generateSitemaps` rather than raise these.
 */
export const MAX_BOOKS = 20_000;
export const MAX_STORES = 2_000;

/** The public pages with no data of their own: the home and the search. */
const STATIC_PAGES: { path: string; changeFrequency: "daily" | "hourly"; priority: number }[] = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: routes.search, changeFrequency: "hourly", priority: 0.9 },
];

type Entry = MetadataRoute.Sitemap[number];
type Read = { slug: string; updatedAt: string };

/** `path` once per locale, each naming every language's address (hreflang). */
function inEveryLocale(path: string, extra: Omit<Entry, "url" | "alternates">, env?: SeoEnv): Entry[] {
  const languages = Object.fromEntries(LOCALES.map((locale) => [locale, localeUrl(path, locale, env)]));
  return LOCALES.map((locale) => ({ url: localeUrl(path, locale, env), alternates: { languages }, ...extra }));
}

/**
 * Every slug of one public list, page after page, up to `max`. The API down or failing midway:
 * what was read so far, never an error (the static pages must always answer).
 */
async function readAll(client: ApiClient, kind: "books" | "stores", max: number): Promise<Read[]> {
  const read: Read[] = [];
  let cursor: string | undefined;
  try {
    do {
      const { data, error } = await client.GET(kind === "books" ? "/v1/sitemap/books" : "/v1/sitemap/stores", {
        params: { query: cursor === undefined ? {} : { cursor } },
        next: { revalidate: SITEMAP_REVALIDATE_S },
      });
      if (error !== undefined || !data) break;
      read.push(...data.items);
      cursor = data.nextCursor ?? undefined;
    } while (cursor !== undefined && read.length < max);
  } catch {
    // The API unreachable: keep what was read.
  }
  return read.slice(0, max);
}

/**
 * `/sitemap.xml` (story 14-06): the home and the search, every book a shop
 * published (`GET /v1/sitemap/books`: in stock, sold out or withdrawn, its page still answers)
 * and every approved shop, each in fr and en with its other language.
 */
export async function buildSitemap(client: ApiClient, env?: SeoEnv): Promise<MetadataRoute.Sitemap> {
  const [books, stores] = await Promise.all([readAll(client, "books", MAX_BOOKS), readAll(client, "stores", MAX_STORES)]);
  return [
    ...STATIC_PAGES.flatMap(({ path, ...extra }) => inEveryLocale(path, extra, env)),
    ...books.flatMap((book) => inEveryLocale(bookHref(book.slug), { lastModified: book.updatedAt, changeFrequency: "daily", priority: 0.8 }, env)),
    ...stores.flatMap((store) => inEveryLocale(storeHref(store.slug), { lastModified: store.updatedAt, changeFrequency: "weekly", priority: 0.7 }, env)),
  ];
}
