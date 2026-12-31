import type { BookPage, PublicStore } from "@binah/openapi-client";
import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { DEFAULT_LOCALE, LOCALES, type Locale, withLocale } from "./locale";

/** What the SEO helpers read of the environment (`process.env`, or a test's). */
export type SeoEnv = { NEXT_PUBLIC_SITE_URL?: string; VERCEL_ENV?: string; readonly [name: string]: string | undefined };

/**
 * The site's public base (canonical, sitemap, Open Graph, JSON-LD; story 14-06):
 * `NEXT_PUBLIC_SITE_URL`, required on the production deployment; elsewhere it falls back to
 * localhost so that the metadata stay valid with no configuration.
 */
export function siteUrl(env: SeoEnv = process.env): string {
  const url = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!url) {
    if (env.VERCEL_ENV === "production") throw new Error("NEXT_PUBLIC_SITE_URL is required in production (story 14-06)");
    return "http://localhost:3000";
  }
  return url.replace(/\/+$/, "");
}

/** Only the production deployment is indexed: a preview or a local server never (story 14-06). */
export const isIndexedDeployment = (env: SeoEnv = process.env): boolean => env.VERCEL_ENV === "production";

/**
 * Private pages (account, cart, checkout, orders, seller, admin, connexion, onboarding, dev):
 * nothing to index, and indexing them wastes the crawl budget of the public pages. `follow:
 * false`: they lead only to other private pages. Rendered `<meta name="robots" content="noindex, nofollow">`.
 */
export const NOINDEX_METADATA = { robots: { index: false, follow: false } } satisfies Metadata;

/** `path` (no prefix, e.g. `/books/x`) in `locale`, absolute. */
export function localeUrl(path: string, locale: Locale, env?: SeoEnv): string {
  return `${siteUrl(env)}${withLocale(path, locale)}`;
}

/**
 * The page's canonical address and its other language (hreflang): `fr`, `en`, and `x-default`
 * the French one, the site's default. `paths`: one path for every language, or each language's own
 * (story 15-11: a book's page, at the address of its printing in that language).
 */
export function localeAlternates(paths: string | Record<Locale, string>, locale: Locale, env?: SeoEnv): NonNullable<Metadata["alternates"]> {
  const url = (l: Locale) => localeUrl(typeof paths === "string" ? paths : paths[l], l, env);
  return {
    canonical: url(locale),
    languages: {
      ...Object.fromEntries(LOCALES.map((l) => [l, url(l)])),
      "x-default": url(DEFAULT_LOCALE),
    },
  };
}

/**
 * The canonical and hreflang alternates of a page with no data of its own (home, search, the
 * bookshops, sell, help; story 12-03), in the request's language.
 */
export async function pageAlternates(path: string): Promise<Pick<Metadata, "alternates">> {
  const locale = (await getLocale()) as Locale;
  return { alternates: localeAlternates(path, LOCALES.includes(locale) ? locale : DEFAULT_LOCALE) };
}

/** Plain text, one line, at most `max` characters (a search result's description), cut at a word. */
export function plainDescription(text: string, max = 160): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${cut.slice(0, space > max / 2 ? space : max - 1).replace(/[\s,;:.]+$/, "")}…`;
}

const SCHEMA = "https://schema.org";

/**
 * The book page's structured data (story 14-06): `Book`, its offers as one `AggregateOffer` in
 * XAF read from the offers the page shows (rule P5), never a price it does not show. No offer
 * left: one `Offer` marked `OutOfStock`, no price (an `AggregateOffer` requires `lowPrice`;
 * review 14-06). Nothing of a reader.
 */
export function bookJsonLd(book: BookPage, url: string, urlOf?: (slug: string) => string) {
  const prices = book.offers.map((offer) => offer.priceXaf);
  // The page's header picture (story 15-01: the edition cover first), else an offer's photo.
  const image = book.picture ?? book.offers.find((offer) => offer.photos.length)?.photos[0];
  // Story 15-13: the known languages of the copies; with no copy, that of the printing.
  const copyLanguages = [...new Set((book.offers.length ? book.offers : [book]).flatMap(({ language }) => (language ? [language] : [])))];
  // Story 15-03: the titles the search trusts fully (an open source, a catalogue match, two shops),
  // and the linked book on sale in another language. Which of the two is the original is not known
  // (no source says it yet, 15-05): each names the other as a translation of the same work.
  const trusted = book.otherTitles.filter((title) => title.fullWeight);
  // Review round 4: only a link the search trusts (the API gives a page link only for a link that holds).
  const linked = urlOf ? trusted.filter((title) => title.linkedSlug !== null) : [];
  return {
    "@context": SCHEMA,
    "@type": "Book",
    name: book.title,
    ...(trusted.length ? { alternateName: trusted.map((title) => title.title) } : {}),
    ...(linked.length
      ? { workTranslation: linked.map((title) => ({ "@type": "Book", name: title.title, inLanguage: title.language, url: urlOf!(title.linkedSlug!) })) }
      : {}),
    author: { "@type": "Person", name: book.author },
    ...(copyLanguages.length ? { inLanguage: copyLanguages.length === 1 ? copyLanguages[0] : copyLanguages } : {}),
    ...(book.isbn ? { isbn: book.isbn } : {}),
    ...(image ? { image } : {}),
    url,
    offers: prices.length
      ? {
          "@type": "AggregateOffer",
          priceCurrency: "XAF",
          offerCount: book.offers.length,
          lowPrice: Math.min(...prices),
          highPrice: Math.max(...prices),
          availability: `${SCHEMA}/InStock`,
        }
      : { "@type": "Offer", priceCurrency: "XAF", availability: `${SCHEMA}/OutOfStock` },
  };
}

/** A shop's page structured data (story 14-06): a `BookStore` (a `LocalBusiness`) with what its page shows. */
export function storeJsonLd(store: PublicStore, url: string, cityName: string) {
  return {
    "@context": SCHEMA,
    "@type": "BookStore",
    name: store.name,
    ...(store.tagline ? { description: store.tagline.value } : {}),
    url,
    address: {
      "@type": "PostalAddress",
      streetAddress: store.address ?? store.district,
      addressLocality: cityName,
      addressCountry: "CM",
    },
    ...(store.hours ? { openingHours: store.hours } : {}),
  };
}
