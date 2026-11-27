"use client";

import { useEffect, useState } from "react";

/** The page's own large search (the home hero) marks itself with this attribute. */
export const HERO_SEARCH_ATTRIBUTE = "data-hero-search";

/**
 * Whether the page's hero search has gone under the top bar (`barHeight` px). True when
 * `enabled` is false or the page has no hero search: then the bar's search is the only
 * one. Watched with an IntersectionObserver whose top edge is the bar's bottom edge.
 */
export function useHeroSearchPassed(enabled: boolean, barHeight = 70): boolean {
  const [passed, setPassed] = useState(!enabled);
  useEffect(() => {
    const target = enabled ? document.querySelector(`[${HERO_SEARCH_ATTRIBUTE}]`) : null;
    if (!target || typeof IntersectionObserver === "undefined") {
      setPassed(true);
      return;
    }
    setPassed(false);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        setPassed(!entry.isIntersecting && entry.boundingClientRect.bottom <= barHeight);
      },
      { rootMargin: `-${barHeight}px 0px 0px 0px`, threshold: 0 },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [enabled, barHeight]);
  return passed;
}

/** The text field of the hero search, or the hero search itself when it is a field. */
export function heroSearchField(): HTMLElement | null {
  const hero = document.querySelector<HTMLElement>(`[${HERO_SEARCH_ATTRIBUTE}]`);
  if (!hero) return null;
  return hero.matches("input, textarea") ? hero : hero.querySelector<HTMLElement>("input, textarea");
}
