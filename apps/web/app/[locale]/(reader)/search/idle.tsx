import { SearchIcon } from "@binah/ui/components/nav-icons";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { RecentShelves } from "@/components/search/recent-shelves";
import { SearchDrawerTrigger } from "@/components/search/search-drawer-trigger";
import { SearchSuggestions } from "@/components/search/search-suggestions";

/**
 * `/search` before a query (story 06-05, board Recherche-mobile, idle part): « Chercher »,
 * the hint, then the suggestion chips and « Récentes » (`SearchSuggestions`, which the phone's
 * search drawer shows too). On a computer the chips wrap, in the results' place.
 *
 * Never blank (story 16-03): under them, a shelf per recent search of this browser
 * (`RecentShelves`), then `shelves`, the server's « Les plus demandés » and rayons (the board's
 * « Ce qu'on cherche à Yaoundé », fed by real counts of paid orders, never invented).
 *
 * On a phone the board's floating glass bar (« Titre, auteur, ISBN… ») sits above the tab
 * bar, under the thumb: only a trigger, it opens the search drawer (decision of 30/11/2026;
 * review 06-05: the page had no search entry of its own on a phone). Its filter button waits
 * for story 06-02's filters, like the filter chips. Without JavaScript it links here; the
 * page is also where direct links land.
 */
export function SearchIdle({ shelves }: { shelves?: ReactNode }) {
  const t = useTranslations("search.idle");
  const tLive = useTranslations("liveSearch");
  const tNav = useTranslations("nav");
  return (
    // On a phone, room at the end for the floating bar over the tab bar.
    <section aria-labelledby="chercher-titre" className="mx-auto w-full max-w-6xl pb-[88px] desktop:pb-0">
      <header className="pt-6 desktop:pt-4">
        <h1 id="chercher-titre" className="font-serif text-[58px] leading-[0.9] font-normal tracking-[-0.02em] text-ink desktop:text-7xl">
          {t("title")}
        </h1>
        <p className="mt-2.5 max-w-[280px] text-sm text-muted desktop:max-w-none desktop:text-base">{tLive("hint")}</p>
      </header>
      <SearchSuggestions className="mt-[22px] desktop:mt-8" />
      <RecentShelves />
      {shelves}
      <div
        data-slot="search-idle-bar"
        className="fixed inset-x-4 bottom-[calc(96px+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-[420px] rounded-dialog p-1.5 glass-panel desktop:hidden"
      >
        <SearchDrawerTrigger
          label={tNav("searchField")}
          className={cn("flex h-12 min-w-0 flex-1 items-center gap-2 rounded-button bg-surface px-3.5 text-[15px] text-muted no-underline shadow-line", focusRing)}
        >
          <SearchIcon size={18} className="shrink-0" />
          <span className="min-w-0 truncate">{tLive("idle.bar")}</span>
        </SearchDrawerTrigger>
      </div>
    </section>
  );
}
