"use client";

import { SEARCH_RULES } from "@binah/shared";
import { buttonVariants } from "@binah/ui/components/button";
import { LiveSearch } from "@binah/ui/components/live-search";
import { SearchIcon } from "@binah/ui/components/nav-icons";
import { useLiveSearchSource } from "@/components/search/use-live-search";
import { routes } from "@/lib/navigation";

/**
 * The hero's own search (boards Main, Accueil-mobile), with the bar's live results under
 * it (story 06-05): the same dropdown on a computer, the same drawer on a phone.
 * `data-hero-search`: the bar's search waits until this one has gone under the bar (epic
 * 01). A plain GET form: without JavaScript it still opens the results. The hero's copy
 * comes from the server (the `home` messages are not sent to the browser).
 */
export function HeroSearch({ label, placeholder, submit }: { label: string; placeholder: string; submit: string }) {
  const live = useLiveSearchSource();
  return (
    <LiveSearch source={live} align="start">
      {(field) => (
        <form
          action={routes.search}
          method="get"
          data-hero-search=""
          onSubmit={field.onSubmit}
          className="flex h-16 items-center gap-3 rounded-full py-2 pr-2 pl-[22px] glass focus-within:ring-2 focus-within:ring-accent"
        >
          <SearchIcon size={20} className="shrink-0 text-ink" />
          <label htmlFor="hero-q" className="sr-only">
            {label}
          </label>
          <input
            {...field.input}
            id="hero-q"
            name="q"
            type="search"
            required
            maxLength={SEARCH_RULES.queryMax}
            placeholder={placeholder}
            className="min-w-0 flex-1 border-0 bg-transparent text-[15.5px] text-ink outline-none placeholder:text-muted"
          />
          <button type="submit" className={buttonVariants({ className: "h-12 rounded-full px-5 text-[14.5px]" })}>
            {submit}
          </button>
        </form>
      )}
    </LiveSearch>
  );
}
