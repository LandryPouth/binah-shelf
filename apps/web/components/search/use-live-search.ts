"use client";

import { createApiClient, type SuggestResults } from "@binah/openapi-client";
import { SEARCH_RULES, searchQueryText, suggestQueryText } from "@binah/shared";
import type { LiveSearchAnswer, LiveSearchSource } from "@binah/ui/components/live-search";
import { Link, useRouter } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import { createElement, useMemo } from "react";
import { LanguagesLine, saysLanguages } from "@/components/catalog/languages-line";
import { MatchedShort } from "@/components/catalog/title-alias";
import { routes } from "@/lib/navigation";
import { realCover } from "@/lib/kept-covers";
import { addRecentSearch } from "@/lib/recent-searches";
import { bookHref, type PageLanguage, quietAfterRateLimit, searchHref, suggestListings } from "@/lib/search";
import { useFormat } from "@/lib/format";

/** The browser's client of the API, on the site's own origin (`/api`, next.config rewrites). */
const browserApi = createApiClient("/api");

/** One for the whole tab: after a 429 the bar, the hero and the drawer all stay quiet. */
const askSuggest = quietAfterRateLimit((q: string, signal: AbortSignal, lang?: PageLanguage) => suggestListings(q, signal, browserApi, lang));

type SuggestItem = SuggestResults["items"][number];

/** A book row of the answer: its slug and its lowest price are there (story 04-10's shape). */
const isBookRow = (item: SuggestItem): boolean => {
  const { slug, minPriceXaf } = item as Partial<Record<keyof SuggestItem, unknown>>;
  return typeof slug === "string" && typeof minPriceXaf === "number";
};

/**
 * The live search's source for the bar and the home's hero field (story 06-05): asks
 * `GET /v1/search/suggest` from SEARCH_RULES.suggestMin characters, turns the answer into
 * the rows of board Recherche-live (French copy from `liveSearch`), opens rows with the
 * router, and keeps each full search in this browser's recent searches.
 */
export function useLiveSearchSource(): LiveSearchSource {
  const format = useFormat();
  const t = useTranslations("liveSearch");
  const router = useRouter();
  const lang = useLocale() as PageLanguage;
  return useMemo(() => {
    const toAnswer = (results: SuggestResults): LiveSearchAnswer => ({
      query: results.query,
      total: results.total,
      // One row per book (story 04-10): « 3 boutiques », « dès 2 000 F »; one shop, no « dès ».
      // A row without the book card's slug and price (an answer of the per-copy shape, cached up
      // to 30 s across the deploy: review P3-1) is skipped, never a crash on its missing price.
      books: results.items.filter(isBookRow).map((item) => ({
        id: item.slug,
        href: bookHref(item.slug),
        title: item.title,
        author: item.author,
        byline: t("byline", { author: item.author, shops: item.shopsCount }),
        // Found by another title (story 15-03): « *Houseboy* (anglais) » under the book's own.
        matched: item.matchedAlias ? createElement(MatchedShort, { alias: item.matchedAlias }) : undefined,
        // Story 15-11: the languages of a book in several; 15-12: or the one its title does not say.
        languages: saysLanguages(item.languages, item.titleLanguage) ? createElement(LanguagesLine, { languages: item.languages, titleLanguage: item.titleLanguage }) : undefined,
        price: t("price", { price: format.priceDigits(item.minPriceXaf) }),
        from: item.shopsCount > 1 ? t("from") : undefined,
        photo: realCover(item) ?? item.photoUrl,
      })),
      // A name the search would refuse as a query (over SEARCH_RULES.queryMax) would open an error page: not offered.
      authors: results.authors.filter((author) => searchQueryText(author.name) !== null).map((author) => ({
        id: `author:${author.name}`,
        href: searchHref(author.name),
        name: author.name,
        meta: t("authorMeta", { books: author.books, shops: author.shops }),
      })),
    });
    return {
      read: suggestQueryText,
      fetch: async (query, signal) => toAnswer(await askSuggest(query, signal, lang)),
      resultsHref: searchHref,
      askHref: routes.requests,
      navigate: (href) => router.push(href),
      onSearch: addRecentSearch,
      linkAs: Link,
      maxLength: SEARCH_RULES.queryMax,
      labels: {
        list: (query) => t("list", { query }),
        books: t("books"),
        authors: (count) => t("authors", { count }),
        seeAll: (total, query) => t("seeAll", { total, query }),
        seeAllShort: (total) => t("seeAllShort", { total }),
        enterHint: t("enterHint"),
        empty: (query) => t("empty", { query }),
        open: t("open"),
        ask: t("ask"),
        clear: t("clear"),
        announce: (total, query) => t("announce", { total, query }),
      },
    };
  }, [t, router, format, lang]);
}
