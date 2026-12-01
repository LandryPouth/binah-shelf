"use client";

import { useIsDesktop } from "@binah/ui/hooks/use-is-desktop";
import { cn } from "@binah/ui/lib/utils";
import { type ReactNode, useEffect, useRef, useState } from "react";

/** The top nav's height (`h-15`, `desktop:h-[70px]` in `top-nav.tsx`): the head sticks right under it. */
const NAV_HEIGHT = { phone: 60, desktop: 70 } as const;

/**
 * The head of the results, held under the top nav while only the books scroll (human request,
 * 01/12/2026). On a computer the whole head holds: the title, the rayons (`head`), the counts,
 * the order and the filters in force (`bar`). On a phone only `bar` holds; the title and the
 * rayons would take too much of a small screen. At rest it lies flat on the page; once stuck it
 * floats, so it turns to glass (`glass-bar`, with the bar's shadow). A sentinel just above the
 * sticky part tells which: when it has gone under the nav, the part below is stuck.
 */
export function ResultsHead({ head, bar }: { head: ReactNode; bar: ReactNode }) {
  const desktop = useIsDesktop();
  const desktopSentinel = useRef<HTMLDivElement>(null);
  const phoneSentinel = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    const sentinel = (desktop ? desktopSentinel : phoneSentinel).current;
    if (!sentinel || typeof IntersectionObserver === "undefined") return;
    const top = desktop ? NAV_HEIGHT.desktop : NAV_HEIGHT.phone;
    const observer = new IntersectionObserver(
      ([entry]) => setStuck(entry !== undefined && !entry.isIntersecting && entry.boundingClientRect.top < top),
      { rootMargin: `-${top}px 0px 0px 0px` },
    );
    observer.observe(sentinel);
    return () => {
      observer.disconnect();
      setStuck(false);
    };
  }, [desktop]);

  return (
    <>
      <div ref={desktopSentinel} aria-hidden="true" data-slot="search-results-head-sentinel" className="hidden h-px desktop:block" />
      <div
        data-slot="search-results-head"
        data-stuck={stuck && desktop ? "" : undefined}
        className={cn(
          // A phone: no box of its own (`contents`), so the bar below holds against the results' column.
          "contents desktop:sticky desktop:top-[70px] desktop:z-30 desktop:-mx-4 desktop:block desktop:px-4 desktop:pt-3 desktop:pb-3 desktop:transition-shadow",
          stuck && desktop ? "desktop:glass-bar" : "desktop:bg-paper",
        )}
      >
        {head}
        <div ref={phoneSentinel} aria-hidden="true" className="h-px desktop:hidden" />
        <div
          data-slot="search-results-head-bar"
          data-stuck={stuck && !desktop ? "" : undefined}
          className={cn(
            "sticky top-15 z-30 -mx-[18px] px-[18px] py-2.5 desktop:static desktop:z-auto desktop:mx-0 desktop:px-0 desktop:py-0",
            stuck && !desktop ? "glass-bar" : "bg-paper desktop:bg-transparent",
          )}
        >
          {bar}
        </div>
      </div>
    </>
  );
}
