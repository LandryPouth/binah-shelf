"use client";

import { ScrollArea } from "@binah/ui/components/scroll-area";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { RecentSearches } from "@/components/search/recent-searches";
import { SearchLink } from "@/components/search/search-link";

/**
 * The board's three rows of suggestions (Recherche-mobile, idle part), each opening its
 * search; the labels and queries are in `liveSearch.idle.chips`. Only the chips a plain text
 * search answers: the board's filter chips (« Moins de 3 000 F », « Près de Bastos »,
 * « Occasion très bon état », « Livres en anglais ») wait for story 06-02's filters, so
 * no chip leads to a search that cannot read it.
 */
const ROWS = [
  ["school", "cameroon", "goncourt"],
  ["comics", "shortNovels", "poetry"],
  ["selfHelp", "mongoBeti", "tleC"],
] as const;

/**
 * What a search shows before anything is typed: the suggestion chips and « Récentes », the
 * last searches of this browser. The idle `/search` page and the phone's search drawer both
 * show it (decision of 30/11/2026: the drawer loses nothing of the page). On a phone the
 * chips run in three rows that scroll sideways, the middle one shifted left as on the board;
 * on a computer they wrap. `onPick`: a chip or a recent search was opened (the drawer closes).
 */
export function SearchSuggestions({ onPick, className }: { onPick?: () => void; className?: string }) {
  const t = useTranslations("liveSearch.idle");
  return (
    <div className={className}>
      <nav aria-label={t("suggestions")} className="-mx-[18px] flex flex-col gap-2.5 desktop:mx-0 desktop:flex-row desktop:flex-wrap desktop:gap-2">
        {ROWS.map((row, index) => (
          // A row scrolls sideways in a ScrollArea on a phone; on a computer the area and the row
          // dissolve (`contents`, the viewport's inner box too), so the chips wrap in the nav.
          <ScrollArea
            key={row[0]}
            orientation="horizontal"
            className="desktop:contents"
            viewportClassName="desktop:contents desktop:[&>div]:contents!"
          >
            <ul
              className={cn(
                "flex gap-2 px-[18px] desktop:contents",
                // The board's middle row starts further left, so the rows do not line up (nothing cut off).
                index === 1 && "pl-2",
              )}
            >
              {row.map((chip) => (
                <li key={chip} className="shrink-0">
                  <SearchLink
                    query={t(`chips.${chip}.query`)}
                    onClick={onPick}
                    className={cn(
                      "inline-flex h-11 items-center rounded-full bg-surface px-3.5 text-[13.5px] font-medium whitespace-nowrap text-ink-2 no-underline shadow-line hover:text-ink desktop:h-10",
                      focusRing,
                    )}
                  >
                    {t(`chips.${chip}.label`)}
                  </SearchLink>
                </li>
              ))}
            </ul>
          </ScrollArea>
        ))}
      </nav>
      <RecentSearches onPick={onPick} />
    </div>
  );
}
