"use client";

import { createApiClient, type SearchFacets } from "@binah/openapi-client";
import { useLocale } from "next-intl";
import { useEffect, useState } from "react";
import { hasSearchFilter, type PageLanguage, type SearchAddress, searchAddressHref, searchListings } from "@/lib/search";

/** Quiet time after the last change before the count is asked: a reader ticking three boxes asks once. */
export const PREVIEW_DELAY_MS = 250;

export type FilterPreview = {
  /** Copies the staged filters leave; null while it is being counted, or when the count failed. */
  total: number | null;
  /** The facets under the staged filters, so each choice's count follows what is ticked. */
  facets: SearchFacets | null;
  failed: boolean;
};

/**
 * What the filters being chosen (`staged`) would leave, before they are applied: the
 * drawer's « Voir N exemplaires » and each choice's count. While `staged` is the address
 * already shown (`applied`), the page's own results answer; otherwise the first page is asked
 * through the site's own `/api` (the reader's own rate limit), after a short pause, the
 * previous question aborted. Neither words nor a filter staged (everything unticked on a
 * filter-only address) is no search: the API would refuse it (INVALID_QUERY), so nothing is
 * asked and the count stays unknown (review 06-02, P3-8).
 */
export function useFilterPreview(
  staged: SearchAddress,
  applied: SearchAddress,
  current: { total: number; facets: SearchFacets | null },
  active: boolean,
): FilterPreview {
  const key = searchAddressHref(staged);
  const same = key === searchAddressHref(applied);
  const askable = staged.q !== null || hasSearchFilter(staged);
  // The page's language, as the results themselves ask (story 15-03): the same question, the same count.
  const lang = useLocale() as PageLanguage;
  const [asked, setAsked] = useState<{ key: string; preview: FilterPreview } | null>(null);

  useEffect(() => {
    if (!active || same || !askable) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchListings(staged.q, 1, createApiClient("/api"), { filters: staged, lang, signal: controller.signal })
        .then((results) => setAsked({ key, preview: { total: results.total, facets: results.facets, failed: false } }))
        .catch(() => {
          if (!controller.signal.aborted) setAsked({ key, preview: { total: null, facets: null, failed: true } });
        });
    }, PREVIEW_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // `key` stands for `staged`: the same address is the same question.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [key, same, active, askable, lang]);

  if (same) return { total: current.total, facets: current.facets, failed: false };
  // Nothing to count: the drawer offers « Voir les exemplaires » (the search's start).
  if (!askable) return { total: null, facets: null, failed: true };
  if (asked?.key === key) return asked.preview;
  return { total: null, facets: null, failed: false };
}
