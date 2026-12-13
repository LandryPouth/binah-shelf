"use client";

import { createApiClient, type BookCard } from "@binah/openapi-client";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { parseRecentSearches, recentSearchesSnapshot, subscribeRecentSearches } from "@/lib/recent-searches";
import { type PageLanguage, searchHref, searchListings } from "@/lib/search";
import { Shelf, SHELF_ROW, ShelvesLoading } from "./shelves";

/** The browser's client of the API, on the site's own origin (`/api`, next.config rewrites). */
const browserApi = createApiClient("/api");

/** How many recent searches get a shelf. */
export const RECENT_SHELVES = 3;

/** What each recent search found: its first books, or none (no result, or the search failed). */
type Found = ReadonlyMap<string, BookCard[]>;

/**
 * The searches still to ask, newest first: only as many as could still make a shelf, so a search
 * without results lets the next one in, and never more than RECENT_SHELVES at a time.
 */
function toAsk(queries: readonly string[], found: Found): string[] {
  const ask: string[] = [];
  let shelves = 0;
  for (const query of queries) {
    if (shelves >= RECENT_SHELVES) break;
    const books = found.get(query);
    if (books === undefined) ask.push(query);
    if (books === undefined || books.length > 0) shelves += 1;
  }
  return ask;
}

/**
 * « Pour « … » » (story 16-03): a shelf for each of the first 3 recent searches of this browser
 * (of the 5 kept) that have results, its first 6 books from the ordinary search (page 1) and
 * « Tout voir → » to it. The searches never leave the browser but as these requests; the server's
 * first render has none. A search without results, or whose request fails, gives no shelf and
 * lets the next one in. « Effacer » under « Récentes » empties the list, and so these shelves.
 * Kept in a `Map`, so a search named like an object's key (« constructor ») is only words.
 */
export function RecentShelves() {
  const t = useTranslations("search.discover");
  const lang = useLocale() as PageLanguage;
  const stored = useSyncExternalStore(subscribeRecentSearches, recentSearchesSnapshot, () => "");
  const queries = useMemo(() => parseRecentSearches(stored) ?? [], [stored]);
  const [found, setFound] = useState<Found>(() => new Map());
  const ask = useMemo(() => toAsk(queries, found), [queries, found]);
  // One controller for the component's life in this language; the searches already asked.
  const controller = useRef<AbortController | null>(null);
  const asked = useRef(new Set<string>());

  useEffect(() => {
    const current = new AbortController();
    controller.current = current;
    const asking = asked.current;
    return () => {
      current.abort();
      asking.clear();
    };
  }, [lang]);

  useEffect(() => {
    const current = controller.current;
    if (!current) return;
    for (const query of ask) {
      if (asked.current.has(query)) continue;
      asked.current.add(query);
      void Promise.resolve()
        .then(() => searchListings(query, 1, browserApi, { signal: current.signal, lang }))
        .then((results) => results.items.slice(0, SHELF_ROW))
        .catch(() => [] as BookCard[])
        .then((books) => {
          if (!current.signal.aborted) setFound((before) => new Map(before).set(query, books));
        });
    }
  }, [ask, lang]);

  const shelves = queries.filter((query) => (found.get(query)?.length ?? 0) > 0).slice(0, RECENT_SHELVES);
  if (shelves.length === 0 && ask.length === 0) return null;
  return (
    <>
      {shelves.map((query) => (
        <Shelf key={query} title={t("forQuery", { query })} books={found.get(query)!} more={searchHref(query)} />
      ))}
      {ask.length > 0 ? <ShelvesLoading rows={1} /> : null}
    </>
  );
}
