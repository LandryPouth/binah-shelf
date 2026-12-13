"use client";

import { createApiClient, type BookCard } from "@binah/openapi-client";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { parseRecentSearches, recentSearchesSnapshot, subscribeRecentSearches } from "@/lib/recent-searches";
import { type PageLanguage, searchHref, searchListings } from "@/lib/search";
import { Shelf, SHELF_ROW, ShelvesLoading } from "./shelves";

/** The browser's client of the API, on the site's own origin (`/api`, next.config rewrites). */
const browserApi = createApiClient("/api");

/** How many recent searches get a shelf. */
export const RECENT_SHELVES = 3;

/** What one recent search found: its first books, or nothing (no result, or the search failed). */
type Found = Record<string, BookCard[]>;

/**
 * « Pour « … » » (story 16-03): a shelf for each of the last 3 searches of this browser that
 * has results, its first 6 books from the ordinary search (page 1) and « Tout voir → » to it.
 * The searches never leave the browser but as these requests; the server's first render has
 * none. A search without results, or whose request fails, gives no shelf (the server's shelves
 * follow). « Effacer » under « Récentes » empties the list, and so these shelves.
 */
export function RecentShelves() {
  const t = useTranslations("search.discover");
  const lang = useLocale() as PageLanguage;
  const stored = useSyncExternalStore(subscribeRecentSearches, recentSearchesSnapshot, () => "");
  const queries = useMemo(() => (parseRecentSearches(stored) ?? []).slice(0, RECENT_SHELVES), [stored]);
  const [found, setFound] = useState<Found>({});

  useEffect(() => {
    const controller = new AbortController();
    for (const query of queries) {
      if (query in found) continue;
      void Promise.resolve()
        .then(() => searchListings(query, 1, browserApi, { signal: controller.signal, lang }))
        .then((results) => results.items.slice(0, SHELF_ROW))
        .catch(() => [] as BookCard[])
        .then((books) => {
          if (!controller.signal.aborted) setFound((before) => ({ ...before, [query]: books }));
        });
    }
    return () => controller.abort();
    // `found` is read to skip what is known, not a reason to ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queries, lang]);

  if (queries.length === 0) return null;
  const pending = queries.filter((query) => !(query in found)).length;
  return (
    <>
      {queries.map((query) => {
        const books = found[query];
        return books && books.length > 0 ? <Shelf key={query} title={t("forQuery", { query })} books={books} more={searchHref(query)} /> : null;
      })}
      {pending > 0 ? <ShelvesLoading rows={1} /> : null}
    </>
  );
}
