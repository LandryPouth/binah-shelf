"use client";

import { type BookCondition, createApiClient, type SuggestResults } from "@binah/openapi-client";
import { suggestQueryText, xafDigits } from "@binah/shared";
import type { LiveSearchAnswer, LiveSearchSource } from "@binah/ui/components/live-search";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { initialsOf } from "@/lib/initials";
import { searchHref } from "@/lib/home";
import { addRecentSearch } from "@/lib/recent-searches";
import { listingHref, suggestListings } from "@/lib/search";

/** The browser's client of the API, on the site's own origin (`/api`, next.config rewrites). */
const browserApi = createApiClient("/api");

/**
 * The live search's source for the bar and the home's hero field (story 06-05): asks
 * `GET /v1/search/suggest` from SEARCH_RULES.suggestMin characters, turns the answer into
 * the rows of board Recherche-live (French copy from `liveSearch`), opens rows with the
 * router, and keeps each full search in this browser's recent searches.
 */
export function useLiveSearchSource(): LiveSearchSource {
  const t = useTranslations("liveSearch");
  const tBook = useTranslations("book");
  const router = useRouter();
  return useMemo(() => {
    const toAnswer = (results: SuggestResults): LiveSearchAnswer => ({
      query: results.query,
      total: results.total,
      books: results.items.map((item) => ({
        id: item.listingId,
        href: listingHref(item.book.slug, item.listingId),
        title: item.book.title,
        author: item.book.author,
        byline: t("byline", { author: item.book.author, shop: item.store.name }),
        price: t("price", { price: xafDigits(item.priceXaf) }),
        condition: tBook(`conditions.${item.condition satisfies BookCondition}`),
        photo: item.photoUrl,
      })),
      authors: results.authors.map((author) => ({
        id: `author:${author.name}`,
        href: searchHref(author.name),
        name: author.name,
        initials: initialsOf(author.name),
        meta: t("authorMeta", { books: author.books, shops: author.shops }),
      })),
    });
    return {
      read: suggestQueryText,
      fetch: async (query, signal) => toAnswer(await suggestListings(query, signal, browserApi)),
      resultsHref: searchHref,
      navigate: (href) => router.push(href),
      onSearch: addRecentSearch,
      linkAs: Link,
      labels: {
        list: (query) => t("list", { query }),
        books: t("books"),
        authors: (count) => t("authors", { count }),
        seeAll: (total, query) => t("seeAll", { total, query }),
        seeAllShort: (total) => t("seeAllShort", { total }),
        enterHint: t("enterHint"),
        empty: (query) => t("empty", { query }),
        clear: t("clear"),
        announce: (total, query) => t("announce", { total, query }),
      },
    };
  }, [t, tBook, router]);
}
