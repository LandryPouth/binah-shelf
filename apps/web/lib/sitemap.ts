import type { ApiClient } from "@binah/openapi-client";
import type { MetadataRoute } from "next";
import { DEFAULT_LOCALE, LOCALES, type Locale } from "./locale";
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

/**
 * How long one sitemap build waits for the API, all its pages together (review 14-06): a
 * cold-starting or stuck API must not hold `/sitemap.xml` (nor the build's prerender) until the
 * platform's timeout. Past it, the static pages and what was read. A test lowers it.
 */
export const sitemapDeadline = { ms: 8000 };

/** The public pages with no data of their own: the home, the search and the legal pages (story 13-03). */
const STATIC_PAGES: { path: string; changeFrequency: "daily" | "hourly"; priority: number }[] = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: routes.search, changeFrequency: "hourly", priority: 0.9 },
  ...[routes.legalTerms, routes.legalPrivacy, routes.legalNotice, routes.legalCookies].map((path) => ({ path, changeFrequency: "daily" as const, priority: 0.2 })),
];

type Entry = MetadataRoute.Sitemap[number];
/** A book carries its address in each language (story 15-14); an answer cached before does not. */
type Read = { slug: string; updatedAt: string; addresses?: Record<Locale, string> };

/** `path` once per locale (one path, or each language's own), each naming every language's address (hreflang). */
function inEveryLocale(path: string | ((locale: Locale) => string), extra: Omit<Entry, "url" | "alternates">, env?: SeoEnv): Entry[] {
  const url = (locale: Locale) => localeUrl(typeof path === "string" ? path : path(locale), locale, env);
  const languages = {
    ...Object.fromEntries(LOCALES.map((locale) => [locale, url(locale)])),
    "x-default": url(DEFAULT_LOCALE),
  };
  return LOCALES.map((locale) => ({ url: url(locale), alternates: { languages }, ...extra }));
}

/** Rejects once `signal` aborts: a GET that never settles still ends at the deadline. */
function untilAborted(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}

/**
 * Every slug of one public list, page after page, up to `max`. The API down, failing midway or
 * past `signal`'s deadline: what was read so far, never an error (the static pages must always
 * answer); a cut-short list is logged, so a truncated sitemap shows in the logs.
 */
async function readAll(client: ApiClient, kind: "books" | "stores", max: number, signal: AbortSignal): Promise<Read[]> {
  const read: Read[] = [];
  let cursor: string | undefined;
  try {
    do {
      const { data, error } = await Promise.race([
        client.GET(kind === "books" ? "/v1/sitemap/books" : "/v1/sitemap/stores", {
          params: { query: cursor === undefined ? {} : { cursor } },
          next: { revalidate: SITEMAP_REVALIDATE_S },
          signal,
        }),
        untilAborted(signal),
      ]);
      if (error !== undefined || !data) {
        console.warn(`sitemap: ${kind} cut short after ${read.length}: the API answered an error`);
        break;
      }
      read.push(...data.items);
      cursor = data.nextCursor ?? undefined;
    } while (cursor !== undefined && read.length < max);
  } catch (cause) {
    console.warn(`sitemap: ${kind} cut short after ${read.length}: ${cause instanceof Error ? cause.message : String(cause)}`);
  }
  return read.slice(0, max);
}

/**
 * `/sitemap.xml` (story 14-06): the home and the search, every book a shop
 * published (`GET /v1/sitemap/books`: in stock, sold out or withdrawn, its page still answers),
 * once each at its address in each language (story 15-14), and every approved shop, each in fr and en with its other language.
 */
export async function buildSitemap(client: ApiClient, env?: SeoEnv): Promise<MetadataRoute.Sitemap> {
  const signal = AbortSignal.timeout(sitemapDeadline.ms);
  const [books, stores] = await Promise.all([readAll(client, "books", MAX_BOOKS, signal), readAll(client, "stores", MAX_STORES, signal)]);
  return [
    ...STATIC_PAGES.flatMap(({ path, ...extra }) => inEveryLocale(path, extra, env)),
    ...books.flatMap((book) => inEveryLocale((locale) => bookHref(book.addresses?.[locale] ?? book.slug), { lastModified: book.updatedAt, changeFrequency: "daily", priority: 0.8 }, env)),
    ...stores.flatMap((store) => inEveryLocale(storeHref(store.slug), { lastModified: store.updatedAt, changeFrequency: "weekly", priority: 0.7 }, env)),
  ];
}
