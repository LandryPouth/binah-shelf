"use client";

import { SlideRow } from "@binah/ui/components/slide-row";
import { useIsDesktop } from "@binah/ui/hooks/use-is-desktop";
import { drawnLine } from "@binah/ui/lib/drawn-line";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { PanelShelf } from "@/components/search/panel-shelf";
import { useRecentSearches } from "@/components/search/recent-searches";
import { SearchLink } from "@/components/search/search-link";

/** Searches to try, none of them a rayon: the shelves below already name those. */
const SUGGESTIONS = ["cameroon", "school", "goncourt"] as const;
/** The recent searches kept in the panel; the idle search page shows them all. */
const RECENT_MAX = 3;

/**
 * What the search panel (the computer's modal, the phone's drawer) shows before anything is typed (owner's
 * requests of 01/01/2027): the shelves of the books in stock (`PanelShelf`)
 * and a few searches, the reader's last ones or, without any, some to try. `onPick`: the panel closes.
 */
export function SearchPanel({ onPick }: { onPick: () => void }) {
  const t = useTranslations("liveSearch.idle");
  const desktop = useIsDesktop();
  const recent = useRecentSearches().slice(0, RECENT_MAX);
  const searches = recent.length > 0 ? recent.map((query) => ({ query, label: query })) : SUGGESTIONS.map((chip) => ({ query: t(`chips.${chip}.query`), label: t(`chips.${chip}.label`) }));
  const label = recent.length > 0 ? t("recent") : t("try");
  const items = searches.map(({ query, label: words }) => (
    <li key={query} className="min-w-0">
      <SearchLink query={query} onClick={onPick} className={cn("group/link inline-flex min-h-11 max-w-full items-center rounded-full text-[14.5px] text-ink no-underline hover:text-accent-strong desktop:min-h-[30px] desktop:text-[14px]", focusRing)}>
        <span className={cn(drawnLine, "truncate")}>{words}</span>
      </SearchLink>
    </li>
  ));
  return (
    <div className="flex min-w-0 grow flex-col">
      {desktop ? null : (
        <SlideRow edge="panel" className="pt-1">
          <ul aria-label={label} className="items-center gap-5 whitespace-nowrap">
            <li aria-hidden="true" className="text-[14.5px] text-muted">
              {label}
            </li>
            {items}
          </ul>
        </SlideRow>
      )}
      <PanelShelf
        onPick={onPick}
        searches={
          <section aria-label={label}>
            <h3 className="mb-1 text-[13px] text-muted">{label}</h3>
            <ul>{items}</ul>
          </section>
        }
      />
      {/* Under the phone's home bar. */}
      <div className="h-[env(safe-area-inset-bottom)] shrink-0" />
    </div>
  );
}
