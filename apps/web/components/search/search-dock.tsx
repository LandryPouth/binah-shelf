"use client";

import { Button } from "@binah/ui/components/button";
import { scrollBackToTop } from "@binah/ui/components/back-to-top";
import { useHtmlFlag } from "@binah/ui/hooks/use-bars";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useState } from "react";

type Phase = "join" | "leave" | null;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/**
 * The search's dock on a phone (story 06-02, approved design): one glass « Filtres » pill
 * above the tab bar, which drops into the tab bar's place while the reader goes down
 * (`data-bars-hidden`). Past 1.5 screens (`data-away`) a separate round ↑ bubble flies in,
 * bumps the pill and settles 8 px beside it (`bs-dock-join`, `bs-dock-hit`), and leaves the
 * same way (`bs-dock-leave`). With less motion asked, there is no phase: the bubble fades in
 * place and nothing travels. Hidden from 701 px, where the column carries the filters.
 */
export function SearchDock({
  label,
  query,
  labels,
  count,
  onOpen,
}: {
  /** The pill's accessible name: the query, the filters in force and the order. */
  label: string;
  /** The summary's lead, « « oyono » », or null without words. */
  query: string | null;
  /** The filters in force, in order: the first two are named, the rest counted. */
  labels: string[];
  count: number;
  onOpen: () => void;
}) {
  const t = useTranslations("search.filters");
  const shell = useTranslations("shell");
  const away = useHtmlFlag("data-away");
  const [phase, setPhase] = useState<Phase>(null);
  const [shown, setShown] = useState(away);

  // `data-away` flipped: play the arrival or the leaving, unless less motion is asked.
  if (shown !== away) {
    setShown(away);
    const reduced = typeof window !== "undefined" && window.matchMedia?.(REDUCED_MOTION).matches;
    setPhase(reduced ? null : away ? "join" : "leave");
  }

  const named = labels.slice(0, 2).join(", ");
  const lead = [query === null ? null : t("summaryQuery", { q: query }), named || null].filter(Boolean).join(" · ") || t("summaryNone");
  const rest = labels.length - 2;

  return (
    <div
      data-slot="search-dock"
      data-bottom-bar=""
      data-merged={away ? "" : undefined}
      data-phase={phase ?? undefined}
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-[calc(96px+env(safe-area-inset-bottom))] z-40 flex justify-center desktop:hidden",
        // Down into the tab bar's place while the reader goes down; never moves with less motion.
        // Unless the tab bar is back because a focus is inside it: then the dock stays above it,
        // never over the focused tab (review 06-02 round 2, WCAG 2.4.11).
        "transition-[translate] duration-[420ms] ease-(--ease-spring) [html[data-bars-hidden]:not(:has([data-slot=tab-bar]:focus-within))_&]:translate-y-[80px]",
        // The reset carries the same guard: a plainer selector would lose to the drop's.
        "motion-reduce:transition-none motion-reduce:[html[data-bars-hidden]:not(:has([data-slot=tab-bar]:focus-within))_&]:translate-y-0",
        // The drawer open over it: the dock steps out of the way.
        "[body:has([data-slot=search-filter-drawer])_&]:invisible",
      )}
    >
      {/* With the bubble, the pair shifts by half of it (52 + 8) / 2, so both stay centred. */}
      <div
        className={cn(
          "relative flex transition-[translate] duration-[420ms] ease-(--ease-spring) motion-reduce:transition-none",
          away && "-translate-x-[30px]",
        )}
      >
        <Button
          variant="bare"
          type="button"
          aria-haspopup="dialog"
          aria-label={label}
          onClick={onOpen}
          className={cn(
            "pointer-events-auto relative z-1 flex h-[52px] max-w-[280px] min-w-[244px] origin-right items-center gap-3 rounded-full pr-2.5 pl-[18px] text-ink glass active:scale-[0.97]",
            phase === "join" && "animate-bs-dock-hit",
            focusRing,
          )}
        >
          <FilterIcon />
          <span aria-hidden="true" className="flex min-w-0 flex-1 flex-col items-start leading-[1.15]">
            <span className="text-[15px] font-medium">{t("title")}</span>
            <span data-slot="search-dock-summary" className="flex max-w-[190px] gap-1 text-xs whitespace-nowrap text-muted">
              {/* The labels give way; « +N » never does. */}
              <span className="min-w-0 truncate">{lead}</span>
              {rest > 0 ? <span className="shrink-0 font-semibold text-accent-strong">{t("more", { count: rest })}</span> : null}
            </span>
          </span>
          {count > 0 ? (
            // Re-keyed on its count: each change plays the pop again.
            <span
              key={count}
              aria-hidden="true"
              data-slot="search-filter-count"
              className="ml-auto grid h-8 min-w-8 shrink-0 animate-bs-pop place-items-center rounded-full bg-accent px-2 text-[13px] font-semibold text-surface"
            >
              {count}
            </span>
          ) : null}
        </Button>
        <Button
          variant="bare"
          type="button"
          data-slot="search-dock-top"
          aria-label={shell("backToTop")}
          tabIndex={away ? undefined : -1}
          inert={!away}
          onClick={() => scrollBackToTop()}
          onAnimationEnd={() => setPhase(null)}
          className={cn(
            "absolute top-0 left-[calc(100%+8px)] grid size-[52px] origin-left place-items-center rounded-full text-ink glass active:scale-[0.97]",
            away ? "pointer-events-auto visible translate-x-0 scale-100 opacity-100" : "pointer-events-none invisible translate-x-16 scale-70 opacity-0",
            phase === "join" && "animate-bs-dock-join",
            phase === "leave" && "visible animate-bs-dock-leave",
            // Less motion: no travel, no squash, a 150 ms fade in place.
            "motion-reduce:translate-x-0 motion-reduce:scale-100 motion-reduce:transition-[opacity,visibility] motion-reduce:duration-150 motion-reduce:ease-linear",
            focusRing,
          )}
        >
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25">
            <path d="M12 19V5M6 11l6-6 6 6" />
          </svg>
        </Button>
      </div>
    </div>
  );
}

function FilterIcon() {
  return (
    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="shrink-0">
      <path d="M4 6h16M7 12h10M10 18h4" />
    </svg>
  );
}
