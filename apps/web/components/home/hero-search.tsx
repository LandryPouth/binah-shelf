"use client";

import { SEARCH_RULES } from "@binah/shared";
import { buttonVariants } from "@binah/ui/components/button";
import { LiveSearch } from "@binah/ui/components/live-search";
import { SearchIcon } from "@binah/ui/components/nav-icons";
import { SearchDrawer, type SearchDrawerLabels } from "@binah/ui/components/search-drawer";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useState } from "react";
import { useLiveSearchSource } from "@/components/search/use-live-search";
import { routes } from "@/lib/navigation";

export type HeroSearchLabels = SearchDrawerLabels & { submit: string };

/**
 * The hero's own search (boards Main, Accueil-mobile), with the live results (story 06-05).
 *
 * - Computer: the field, and the bar's dropdown under it (its right edge on the field's,
 *   the page's edge). `data-hero-search`: the bar's search waits until this one has gone
 *   under the bar (epic 01). A plain GET form: without JavaScript it still opens the results.
 * - Phone: the same pill is only a trigger (decision of 30/11/2026): it opens the search
 *   drawer, the field and its results inside. Without JavaScript it links to the search page.
 *
 * The copy comes from the server (the `home` messages are not sent to the browser).
 */
export function HeroSearch({ labels }: { labels: HeroSearchLabels }) {
  const live = useLiveSearchSource();
  const [open, setOpen] = useState(false);
  const pill = "flex h-16 items-center gap-3 rounded-full py-2 pr-2 pl-[22px] glass";
  const submit = buttonVariants({ className: "h-12 rounded-full px-5 text-[14.5px]" });
  return (
    <>
      <LiveSearch source={live} align="end">
        {(field) => (
          <form
            action={routes.search}
            method="get"
            data-hero-search=""
            onSubmit={field.onSubmit}
            className={cn(pill, "hidden focus-within:ring-2 focus-within:ring-accent desktop:flex")}
          >
            <SearchIcon size={20} className="shrink-0 text-ink" />
            <label htmlFor="hero-q" className="sr-only">
              {labels.label}
            </label>
            <input
              {...field.input}
              id="hero-q"
              name="q"
              type="search"
              required
              maxLength={SEARCH_RULES.queryMax}
              placeholder={labels.placeholder}
              className="min-w-0 flex-1 border-0 bg-transparent text-[15.5px] text-ink outline-none placeholder:text-muted"
            />
            <button type="submit" className={submit}>
              {labels.submit}
            </button>
          </form>
        )}
      </LiveSearch>
      <Link
        href={routes.search}
        aria-label={labels.label}
        aria-haspopup="dialog"
        data-slot="hero-search-trigger"
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          setOpen(true);
        }}
        className={cn(pill, "no-underline desktop:hidden", focusRing)}
      >
        <SearchIcon size={20} className="shrink-0 text-ink" />
        <span className="min-w-0 flex-1 truncate text-[15.5px] text-muted">{labels.placeholder}</span>
        <span aria-hidden="true" className={cn(submit, "pointer-events-none")}>
          {labels.submit}
        </span>
      </Link>
      <SearchDrawer open={open} onOpenChange={setOpen} source={live} action={routes.search} labels={labels} />
    </>
  );
}
