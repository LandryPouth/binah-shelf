"use client";

import { SlideRow } from "@binah/ui/components/slide-row";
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
 * What the idle `/search` page shows before anything is typed: the suggestion chips and « Récentes », the
 * last searches of this browser (the search panel has its own, `SearchPanel`). On a phone the
 * chips run in three rows that slide sideways, the middle one shifted left as on the board;
 * on a computer they wrap.
 */
export function SearchSuggestions({ className }: { className?: string }) {
  const t = useTranslations("liveSearch.idle");
  return (
    <div className={className}>
      <nav aria-label={t("suggestions")} className="-mx-[18px] flex flex-col gap-2.5 desktop:mx-0 desktop:flex-row desktop:flex-wrap desktop:gap-2">
        {ROWS.map((row, index) => (
          // A row slides sideways on a phone; on a computer it dissolves (`contents`), so the chips wrap in the nav.
          <SlideRow key={row[0]} phoneOnly edge="page" className="desktop:contents" viewportClassName="desktop:contents">
            <ul
              className={cn(
                "gap-2 desktop:contents!",
                // The board's middle row starts further left, so the rows do not line up (nothing cut off).
                index === 1 && "max-desktop:[&>*:first-child]:ml-2!",
              )}
            >
              {row.map((chip) => (
                <li key={chip} className="shrink-0">
                  <SearchLink
                    query={t(`chips.${chip}.query`)}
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
          </SlideRow>
        ))}
      </nav>
      <RecentSearches />
    </div>
  );
}
