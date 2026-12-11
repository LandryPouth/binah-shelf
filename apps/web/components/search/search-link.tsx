"use client";

import { Link } from "@/i18n/navigation";
import type { ComponentProps } from "react";
import { addRecentSearch } from "@/lib/recent-searches";
import { searchHref } from "@/lib/search";

/**
 * A link that opens the search for `query` — a suggestion chip of the home or of the idle
 * search page, a row of « Récentes » — and keeps it in this browser's recent searches, as a
 * typed search is (review 06-05: « les 5 dernières recherches », whatever started them).
 */
export function SearchLink({ query, onClick, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { query: string }) {
  return (
    <Link
      {...props}
      href={searchHref(query)}
      onClick={(event) => {
        addRecentSearch(query);
        onClick?.(event);
      }}
    />
  );
}
