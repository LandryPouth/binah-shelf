"use client";

import { buttonVariants } from "@binah/ui/components/button";
import { SearchIcon } from "@binah/ui/components/nav-icons";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { SearchDrawerTrigger } from "@/components/search/search-drawer-trigger";

export type HeroSearchLabels = { label: string; placeholder: string; submit: string };

/**
 * The hero's own search (boards Main, Accueil-mobile): a trigger at every width. It opens the page's one
 * search, a modal on a computer (owner's request of 01/01/2027) and a drawer on a phone (decision of
 * 30/11/2026), with the field and its live results inside. Without JavaScript it links to the search page.
 * `data-hero-search`: the bar keeps its own search out of sight until this one has gone under it (epic 01).
 *
 * The copy comes from the server (the `home` messages are not sent to the browser).
 */
export function HeroSearch({ labels }: { labels: HeroSearchLabels }) {
  return (
    <div data-hero-search="">
      <SearchDrawerTrigger
        label={labels.label}
        slot="hero-search-trigger"
        className={cn(
          "group/search flex h-16 cursor-text items-center gap-3 rounded-full py-2 pr-2 pl-[22px] no-underline glass hover:ring-1 hover:ring-accent/50 motion-safe:transition-shadow motion-safe:duration-300",
          focusRing,
        )}
      >
        <SearchIcon size={20} className="shrink-0 text-ink" />
        <span className="min-w-0 flex-1 truncate text-[15.5px] text-muted">{labels.placeholder}</span>
        <span aria-hidden="true" className={cn(buttonVariants({ className: "h-12 rounded-full px-5 text-[14.5px]" }), "group-hover/search:bg-accent-strong")}>
          {labels.submit}
        </span>
      </SearchDrawerTrigger>
    </div>
  );
}
