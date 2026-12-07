"use client";

import { Button } from "@binah/ui/components/button";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { useId, useMemo, useSyncExternalStore } from "react";
import { SearchLink } from "@/components/search/search-link";
import { clearRecentSearches, parseRecentSearches, recentSearchesSnapshot, subscribeRecentSearches } from "@/lib/recent-searches";

/**
 * « Récentes » of the idle search page: the last searches of this browser, each opening
 * its search, and « Effacer » to forget them. The server cannot know them: the first render
 * has none, the browser's follow. Nothing is drawn while there is none, or when storage is
 * blocked. `onPick`: a recent search was opened (the drawer closes).
 */
export function RecentSearches({ onPick }: { onPick?: () => void }) {
  const t = useTranslations("liveSearch.idle");
  const stored = useSyncExternalStore(subscribeRecentSearches, recentSearchesSnapshot, () => "");
  const recent = useMemo(() => parseRecentSearches(stored) ?? [], [stored]);
  // The idle page and the drawer over it can both show it: an id of its own each.
  const heading = useId();
  if (recent.length === 0) return null;
  return (
    <section aria-labelledby={heading} className="mt-[30px] desktop:mt-12 desktop:max-w-xl">
      <div className="flex items-baseline justify-between gap-4 border-b-2 border-ink pb-2.5">
        <h2 id={heading} className="text-[11.5px] font-semibold tracking-[0.12em] text-muted uppercase">
          {t("recent")}
        </h2>
        <Button
          variant="bare"
          type="button"
          aria-label={t("clearRecentLabel")}
          onClick={() => {
            clearRecentSearches();
          }}
          className={cn("min-h-11 rounded-full px-1 text-[13px] text-muted hover:text-ink desktop:min-h-0", focusRing)}
        >
          {t("clearRecent")}
        </Button>
      </div>
      <ul>
        {recent.map((query) => (
          <li key={query} className="border-b border-line">
            <SearchLink query={query} onClick={onPick} className={cn("flex min-h-12 items-center gap-3 py-3 text-[15px] text-ink no-underline", focusRing)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className="shrink-0 text-muted">
                <circle cx="12" cy="12" r="8" />
                <path d="M12 8v4l3 2" />
              </svg>
              <span className="min-w-0 flex-1 truncate">{query}</span>
              <span aria-hidden="true" className="text-muted">
                ↖
              </span>
            </SearchLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
