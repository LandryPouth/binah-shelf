"use client";

import { createApiClient, type SearchResults } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { BookCard } from "@/components/catalog/book-card";
import { InvalidCursorError, lastSearchPage, type PageLanguage, type SearchAddress, searchAddressHref, searchListings, searchPageHref } from "@/lib/search";

/** The books of the list. */
const COPY = ":scope > li[data-slot=search-book]";

/** The next page starts loading about a screen and a half before the reader reaches the grid's end. */
const PRELOAD_MARGIN = "0px 0px 1400px 0px";

/**
 * Where the loaded pages and the position are kept, in the history entry of this address.
 * `v2`: pages of books (story 04-10); a page saved before held copies, under the old key.
 */
const SAVED = "binahSearch:v2";

type Saved = { key: string; pages: SearchResults[]; scrollY: number };

/** A saved page of books: every item has its slug and its price (review P2-1: no older shape). */
function isBookPage(page: unknown): page is SearchResults {
  const items = (page as { items?: unknown } | null)?.items;
  return (
    Array.isArray(items) &&
    items.every((item: { slug?: unknown; minPriceXaf?: unknown } | null) => typeof item?.slug === "string" && typeof item.minPriceXaf === "number")
  );
}

/** The pages this history entry already loaded, when they are for this very list and of books. */
function readSaved(key: string): Saved | null {
  try {
    const saved = (window.history.state as Record<string, unknown> | null)?.[SAVED] as Saved | undefined;
    return saved?.key === key && Array.isArray(saved.pages) && saved.pages.length > 0 && saved.pages.every(isBookPage) ? saved : null;
  } catch {
    return null;
  }
}

/**
 * Kept on the current history entry, beside the router's own state (Next keeps custom keys
 * on a back/forward): a new search is a new entry and starts fresh, « Retour » finds them.
 */
function writeSaved(saved: Saved) {
  try {
    window.history.replaceState({ ...(window.history.state as object | null), [SAVED]: saved }, "");
  } catch {
    // Storage refused (size, privacy mode): « Retour » shows page 1, nothing breaks.
  }
}

/**
 * The results grid, continued as the reader scrolls: the first page comes rendered by
 * the server, the following ones (24 books each, story 04-10) load in the browser before the reader
 * reaches the end, through the site's own `/api` (each reader on their own rate limit).
 * Each next page starts right after the last book shown (the API's `next` cursor), so a
 * book sold out meanwhile leaves no gap.
 *
 * - While a page loads, a line under the grid says so; a page that fails keeps the books
 *   shown and waits for « Réessayer » (the sentinel, still on screen, would otherwise ask
 *   again in a loop). « Réessayer » and « Voir la suite » stay in place while they load
 *   (disabled, « Chargement… »), so the focus never falls back to the page's start.
 * - While another page can still load, the footer is held back (`data-footer-held`,
 *   read by the reader shell only when scripting is on): the reader never meets it with
 *   books still to come, and a reader without JavaScript keeps it.
 * - A browser without IntersectionObserver gets a « Voir la suite » button instead.
 * - Each loaded page is announced politely to screen readers with the running count
 *   (« 24 livres de plus, 72 affichés »: a new text each time, so each one is read),
 *   then the end line; after « Réessayer » or « Voir la suite », focus moves to the first
 *   new book.
 * - The loaded pages and the position are kept in the history entry: opening a book and
 *   coming back finds the same list, at the same place.
 * - At the end of a list that needed more than one page, read from page 1, a thin rule and
 *   « Vous avez vu les N livres », N being the books actually shown.
 * - Without JavaScript, a `?page=` link (in `<noscript>`) leads to the next page; the way
 *   back is the page's own « ← Résultats précédents ».
 */
export function SearchListings({ initial, address }: { initial: SearchResults; address: SearchAddress }) {
  const t = useTranslations("search");
  const lang = useLocale() as PageLanguage;
  // The search with its filters and order (story 06-02): each one its own list.
  const key = `${searchAddressHref(address)}|${initial.page}`;
  const [pages, setPages] = useState<SearchResults[]>([initial]);
  const [loadingNow, setLoadingNow] = useState(false);
  const [failed, setFailed] = useState(false);
  const [observerMissing, setObserverMissing] = useState(false);
  const loading = useRef(false);
  const focusFrom = useRef<number | null>(null);
  const restoreY = useRef<number | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);

  const last = pages[pages.length - 1]!;
  const hasNext = last.next !== null && last.items.length > 0;

  // Back from a book: the pages loaded before, then the position, before the first paint.
  useLayoutEffect(() => {
    const saved = readSaved(key);
    if (!saved || saved.pages.length < 2) return;
    restoreY.current = saved.scrollY;
    // history.state exists only in the browser, after hydration: read here, not in useState.
    // oxlint-disable-next-line react/set-state-in-effect
    setPages(saved.pages);
  }, [key]);

  useLayoutEffect(() => {
    if (restoreY.current === null || pages.length < 2) return;
    window.scrollTo(0, restoreY.current);
    restoreY.current = null;
  }, [pages]);

  useEffect(() => {
    if (pages.length > 1) writeSaved({ key, pages, scrollY: window.scrollY });
  }, [key, pages]);

  // The position as the reader leaves: a click on a book, or the page going away.
  useEffect(() => {
    const keep = () => {
      const saved = readSaved(key);
      if (saved) writeSaved({ ...saved, scrollY: window.scrollY });
    };
    const target = list.current;
    target?.addEventListener("click", keep, { capture: true });
    window.addEventListener("pagehide", keep);
    return () => {
      target?.removeEventListener("click", keep, { capture: true });
      window.removeEventListener("pagehide", keep);
    };
  }, [key]);

  const loadNext = useCallback(
    async (options?: { focusNew: boolean }) => {
      if (loading.current || last.next === null) return;
      loading.current = true;
      setLoadingNow(true);
      try {
        const next = await searchListings(address.q, { after: last.next }, createApiClient("/api"), { filters: address, lang });
        focusFrom.current = options?.focusNew ? (list.current?.querySelectorAll(COPY).length ?? 0) : null;
        setPages((loaded) => [...loaded, next]);
        setFailed(false);
      } catch (failure) {
        if (failure instanceof InvalidCursorError) {
          // A cursor from an older list (review P3-1): « Réessayer » would send it again and fail
          // again. The list starts over from its first page, which the reader can then continue.
          try {
            const first = await searchListings(address.q, 1, createApiClient("/api"), { filters: address, lang });
            focusFrom.current = null;
            // The stale pages leave the history entry too: « Retour » finds the fresh list.
            writeSaved({ key, pages: [first], scrollY: 0 });
            setPages([first]);
            setFailed(false);
            return;
          } catch {
            // Page 1 failed too: « Réessayer » below, which starts over from page 1 as well.
          }
        }
        setFailed(true);
        // « Réessayer » stayed in place: the keyboard is still on it.
        if (options?.focusNew) retryButton.current?.focus();
      } finally {
        loading.current = false;
        setLoadingNow(false);
      }
    },
    [address, key, last.next, lang],
  );

  useEffect(() => {
    // Known only in the browser, after hydration (the server renders the observer's case).
    // oxlint-disable-next-line react/set-state-in-effect
    if (typeof IntersectionObserver !== "function") setObserverMissing(true);
  }, []);

  // After « Réessayer » or « Voir la suite » succeeds, focus moves to the first book it
  // brought; if every book was already shown, to the last one, never to the page's start.
  useEffect(() => {
    if (focusFrom.current === null) return;
    const children = list.current?.querySelectorAll(COPY);
    const first = children?.[focusFrom.current] ?? children?.[children.length - 1];
    focusFrom.current = null;
    first?.querySelector("a")?.focus();
  }, [pages]);

  useEffect(() => {
    const target = sentinel.current;
    if (!target || !hasNext || loadingNow || failed || typeof IntersectionObserver !== "function") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadNext();
      },
      { rootMargin: PRELOAD_MARGIN },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasNext, loadingNow, failed, loadNext]);

  // A book can be on two pages when stock moves between them: shown once, counted once.
  const shownBefore = new Set(pages.slice(0, -1).flatMap((page) => page.items.map((item) => item.slug)));
  const items = [...new Map(pages.flatMap((page) => page.items).map((item) => [item.slug, item])).values()];
  const added = items.length - shownBefore.size;
  const showsEnd = !hasNext && pages.length > 1 && initial.page === 1;

  // Screen readers hear each loaded page with the running count, then the end line, without
  // moving their focus: a new text at each page (the count grows), so none is skipped.
  const more = pages.length < 2 ? "" : t("more.loaded", { count: added, shown: items.length });
  const announcement = showsEnd ? `${more}. ${t("more.end", { count: items.length })}` : more;

  const busyLabel = (label: string) => (loadingNow ? t("more.loading") : label);

  return (
    <>
      <ul
        ref={list}
        aria-label={t("results")}
        aria-busy={loadingNow}
        className="mt-4 divide-y divide-line desktop:mt-6 desktop:grid desktop:grid-cols-[repeat(auto-fill,minmax(176px,1fr))] desktop:gap-x-6 desktop:gap-y-10 desktop:divide-y-0"
      >
        {items.map((item) => (
          <li key={item.slug} data-slot="search-book">
            <BookCard book={item} language={address.language} />
          </li>
        ))}
      </ul>

      {loadingNow && !failed && !observerMissing ? (
        <p data-slot="search-loading" aria-hidden="true" className="py-10 text-center text-sm text-muted">
          {t("more.loading")}
        </p>
      ) : null}

      {failed ? (
        <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-muted">{t("more.failed")}</p>
          <Button
            ref={retryButton}
            variant="outline"
            className="rounded-full"
            aria-disabled={loadingNow || undefined}
            onClick={() => void loadNext({ focusNew: true })}
          >
            {busyLabel(t("more.retry"))}
          </Button>
        </div>
      ) : null}

      {observerMissing && hasNext && !failed ? (
        <div className="flex justify-center py-10">
          <Button
            variant="outline"
            className="rounded-full"
            aria-disabled={loadingNow || undefined}
            onClick={() => void loadNext({ focusNew: true })}
          >
            {busyLabel(t("more.showMore"))}
          </Button>
        </div>
      ) : null}

      <p aria-live="polite" data-slot="search-announcement" className="sr-only">
        {announcement}
      </p>

      <div ref={sentinel} data-slot="search-sentinel" className="h-px" />

      {hasNext && !failed && !observerMissing ? <span data-footer-held hidden /> : null}

      {showsEnd ? (
        <div data-slot="search-end" className="flex flex-col items-center gap-3 py-12 text-center">
          <span aria-hidden="true" className="h-px w-16 bg-line" />
          <p className="text-sm text-muted">{t("more.end", { count: items.length })}</p>
        </div>
      ) : null}

      {initial.page < lastSearchPage(initial) ? (
        <noscript>
          <nav aria-label={t("pages")} className="mt-10 flex justify-end text-sm">
            <a href={searchPageHref(address, initial.page + 1)}>{t("next")}</a>
          </nav>
        </noscript>
      ) : null}
    </>
  );
}
