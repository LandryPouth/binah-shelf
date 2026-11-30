"use client";

import { createApiClient, type SearchResults } from "@binah/openapi-client";
import { Button } from "@binah/ui/components/button";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { ListingCard } from "@/components/catalog/listing-card";
import { searchListings, searchPageHref } from "@/lib/search";

/** The next page starts loading about a screen and a half before the reader reaches the grid's end. */
const PRELOAD_MARGIN = "0px 0px 1400px 0px";

/**
 * The results grid, continued as the reader scrolls: the first page comes rendered by
 * the server, the following ones (24 copies each) load in the browser before the reader
 * reaches the end, through the site's own `/api` (each reader on their own rate limit).
 *
 * - A page that fails to load keeps the copies already shown and waits for « Réessayer »:
 *   the sentinel, still on screen, would otherwise ask again in a loop.
 * - While another page can still load, the footer is held back (`data-footer-held`,
 *   read by the reader shell only when scripting is on): the reader never meets it with
 *   copies still to come, and a reader without JavaScript keeps it.
 * - A browser without IntersectionObserver gets a « Voir la suite » button instead.
 * - Each loaded page is announced politely to screen readers (« 24 exemplaires de plus »),
 *   then the end line; after a successful « Réessayer », focus moves to the first new copy.
 * - At the end of a list that needed more than one page, read from page 1, a thin rule and
 *   « Vous avez vu les N exemplaires », N being the copies actually shown.
 * - Without JavaScript, `?page=` links (in `<noscript>`) page through the same results.
 */
export function SearchListings({ initial }: { initial: SearchResults }) {
  const t = useTranslations("search");
  const [pages, setPages] = useState<SearchResults[]>([initial]);
  const [status, setStatus] = useState<"idle" | "loading" | "failed">("idle");
  const [announcement, setAnnouncement] = useState("");
  const [observerMissing, setObserverMissing] = useState(false);
  const loading = useRef(false);
  const focusFrom = useRef<number | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const last = pages[pages.length - 1]!;
  const lastPage = Math.ceil(initial.total / initial.pageSize);
  const hasNext = last.page < lastPage && last.items.length > 0;

  const loadNext = useCallback(async (options?: { focusNew: boolean }) => {
    if (loading.current) return;
    loading.current = true;
    setStatus("loading");
    try {
      const next = await searchListings(initial.query, last.page + 1, createApiClient("/api"));
      focusFrom.current = options?.focusNew ? (list.current?.children.length ?? 0) : null;
      setPages((loaded) => [...loaded, next]);
      setStatus("idle");
    } catch {
      setStatus("failed");
    } finally {
      loading.current = false;
    }
  }, [initial.query, last.page]);

  useEffect(() => {
    if (typeof IntersectionObserver !== "function") setObserverMissing(true);
  }, []);

  // After « Réessayer » (or « Voir la suite ») succeeds, the button is gone: focus moves to
  // the first copy it brought, not to the page's start.
  useEffect(() => {
    if (focusFrom.current === null) return;
    const first = list.current?.children[focusFrom.current]?.querySelector("a");
    focusFrom.current = null;
    first?.focus();
  }, [pages]);

  useEffect(() => {
    const target = sentinel.current;
    if (!target || !hasNext || status !== "idle" || typeof IntersectionObserver !== "function") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadNext();
      },
      { rootMargin: PRELOAD_MARGIN },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasNext, status, loadNext]);

  // A copy can move from one page to the next while the reader scrolls (stock changes): shown once.
  const items = [...new Map(pages.flatMap((page) => page.items).map((item) => [item.listingId, item])).values()];
  const showsEnd = !hasNext && pages.length > 1 && initial.page === 1;

  // Screen readers hear each loaded page, then the end line, without moving their focus.
  useEffect(() => {
    if (pages.length < 2) return;
    const more = t("more.loaded", { count: pages[pages.length - 1]!.items.length });
    setAnnouncement(showsEnd ? `${more}. ${t("more.end", { count: items.length })}` : more);
  }, [pages, showsEnd, items.length, t]);

  return (
    <>
      <ul
        ref={list}
        aria-label={t("results")}
        aria-busy={status === "loading"}
        className="mt-4 divide-y divide-line desktop:mt-6 desktop:grid desktop:grid-cols-5 desktop:gap-x-6 desktop:gap-y-10 desktop:divide-y-0"
      >
        {items.map((item) => (
          <li key={item.listingId}>
            <ListingCard item={item} />
          </li>
        ))}
      </ul>

      {status === "failed" ? (
        <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-muted">{t("more.failed")}</p>
          <Button variant="outline" className="rounded-full" onClick={() => void loadNext({ focusNew: true })}>
            {t("more.retry")}
          </Button>
        </div>
      ) : null}

      {observerMissing && hasNext && status === "idle" ? (
        <div className="flex justify-center py-10">
          <Button variant="outline" className="rounded-full" onClick={() => void loadNext({ focusNew: true })}>
            {t("more.showMore")}
          </Button>
        </div>
      ) : null}

      <p aria-live="polite" data-slot="search-announcement" className="sr-only">
        {announcement}
      </p>

      <div ref={sentinel} data-slot="search-sentinel" className="h-px" />

      {hasNext && status !== "failed" && !observerMissing ? <span data-footer-held hidden /> : null}

      {showsEnd ? (
        <div data-slot="search-end" className="flex flex-col items-center gap-3 py-12 text-center">
          <span aria-hidden="true" className="h-px w-16 bg-line" />
          <p className="text-sm text-muted">{t("more.end", { count: items.length })}</p>
        </div>
      ) : null}

      <noscript>
        <nav aria-label={t("pages")} className="mt-10 flex items-center justify-between gap-4 text-sm">
          {initial.page > 1 ? <a href={searchPageHref(initial.query, initial.page - 1)}>{t("previous")}</a> : <span />}
          {initial.page < lastPage ? <a href={searchPageHref(initial.query, initial.page + 1)}>{t("next")}</a> : <span />}
        </nav>
      </noscript>
    </>
  );
}
