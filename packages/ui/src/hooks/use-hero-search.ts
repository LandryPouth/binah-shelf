"use client";

import { useEffect, useState } from "react";

/** The page's own large search (the home hero) marks itself with this attribute. */
export const HERO_SEARCH_ATTRIBUTE = "data-hero-search";

/**
 * Whether the page's hero search has gone under the top bar (`barHeight` px). True when
 * `enabled` is false or the page has no hero search: then the bar's search is the only
 * one. Watched with an IntersectionObserver whose top edge is the bar's bottom edge. The bar
 * outlives the page under it: the hero search may arrive after it, or be replaced (navigation,
 * streaming), so it is looked for again whenever the page's elements change.
 */
export function useHeroSearchPassed(enabled: boolean, barHeight = 70): boolean {
  const [passed, setPassed] = useState(!enabled);
  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === "undefined") {
      setPassed(true);
      return;
    }
    let target: Element | null = null;
    const observer = new IntersectionObserver(
      (entries) => {
        // A quick scroll there and back gives several entries at once: only the last one is now.
        const entry = entries.at(-1);
        if (!entry) return;
        setPassed(!entry.isIntersecting && entry.boundingClientRect.bottom <= barHeight);
      },
      { rootMargin: `-${barHeight}px 0px 0px 0px`, threshold: 0 },
    );
    const find = () => {
      if (target?.isConnected) return;
      const found = document.querySelector(`[${HERO_SEARCH_ATTRIBUTE}]`);
      if (target) observer.disconnect();
      target = found;
      setPassed(found === null);
      if (found) observer.observe(found);
    };
    find();
    const changes = new MutationObserver(find);
    changes.observe(document.body, { childList: true, subtree: true });
    return () => {
      changes.disconnect();
      observer.disconnect();
    };
  }, [enabled, barHeight]);
  return passed;
}
