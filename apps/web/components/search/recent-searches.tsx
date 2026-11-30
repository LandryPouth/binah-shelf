"use client";

import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo, useSyncExternalStore } from "react";
import { searchHref } from "@/lib/search";
import { clearRecentSearches, parseRecentSearches, recentSearchesSnapshot, subscribeRecentSearches } from "@/lib/recent-searches";

/**
 * « Récentes » of the idle search page: the last searches of this browser, each opening
 * its search, and « Effacer » to forget them. The server cannot know them: the first render
 * has none, the browser's follow. Nothing is drawn while there is none, or when storage is
 * blocked.
 */
export function RecentSearches() {
  const t = useTranslations("search.idle");
  const stored = useSyncExternalStore(subscribeRecentSearches, recentSearchesSnapshot, () => "");
  const recent = useMemo(() => parseRecentSearches(stored) ?? [], [stored]);
  if (recent.length === 0) return null;
  return (
    <section aria-labelledby="recentes-titre" className="mt-[30px] desktop:mt-12 desktop:max-w-xl">
      <div className="flex items-baseline justify-between gap-4 border-b-2 border-ink pb-2.5">
        <h2 id="recentes-titre" className="text-[11.5px] font-semibold tracking-[0.12em] text-muted uppercase">
          {t("recent")}
        </h2>
        <button
          type="button"
          aria-label={t("clearRecentLabel")}
          onClick={() => {
            clearRecentSearches();
          }}
          className={cn("min-h-11 rounded-full px-1 text-[13px] text-muted hover:text-ink desktop:min-h-0", focusRing)}
        >
          {t("clearRecent")}
        </button>
      </div>
      <ul>
        {recent.map((query) => (
          <li key={query} className="border-b border-line">
            <Link href={searchHref(query)} className={cn("flex min-h-12 items-center gap-3 py-3 text-[15px] text-ink no-underline", focusRing)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className="shrink-0 text-muted">
                <circle cx="12" cy="12" r="8" />
                <path d="M12 8v4l3 2" />
              </svg>
              <span className="min-w-0 flex-1 truncate">{query}</span>
              <span aria-hidden="true" className="text-muted">
                ↖
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
