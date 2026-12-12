"use client";

import { Link } from "@/i18n/navigation";
import type { ReactNode } from "react";
import { routes } from "@/lib/navigation";
import { opensSearchDrawer } from "@/lib/search-drawer";

/**
 * A phone's search entry that is only a trigger (decision of 30/11/2026): it opens the page's
 * search drawer (mounted with the reader's top bar), the field and its live results inside.
 * Without JavaScript, or with a modifier key, it is the link to the search page. `children`
 * draws it (the hero's pill, the idle page's floating bar); `label` names it.
 */
export function SearchDrawerTrigger({ label, className, slot, children }: { label: string; className?: string; slot?: string; children: ReactNode }) {
  return (
    <Link href={routes.search} aria-label={label} aria-haspopup="dialog" data-slot={slot} onClick={opensSearchDrawer} className={className}>
      {children}
    </Link>
  );
}
