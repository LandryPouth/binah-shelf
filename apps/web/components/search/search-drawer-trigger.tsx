"use client";

import { Link } from "@/i18n/navigation";
import type { ComponentProps, ReactNode } from "react";
import { routes } from "@/lib/navigation";
import { opensSearchDrawer } from "@/lib/search-drawer";

/**
 * A search entry that is only a trigger (decision of 30/11/2026): it opens the page's search panel
 * (mounted with the reader's top bar; a modal on a computer, a drawer on a phone), the field and its
 * live results inside.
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

/**
 * The link of a state or a button whose address may be the search page (« Chercher un livre »): there it
 * opens the search panel instead; any other address, or without JavaScript, it is the plain link.
 */
export function LinkOrSearch({ onClick, ...props }: ComponentProps<typeof Link>) {
  const search = props.href === routes.search;
  return (
    <Link
      {...props}
      aria-haspopup={search ? "dialog" : undefined}
      onClick={(event) => {
        if (search) opensSearchDrawer(event);
        onClick?.(event);
      }}
    />
  );
}
