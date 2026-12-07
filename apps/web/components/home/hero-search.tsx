"use client";

import { Button, buttonVariants } from "@binah/ui/components/button";
import { InputGroupInput } from "@binah/ui/components/input-group";
import { Label } from "@binah/ui/components/label";
import { LiveSearch } from "@binah/ui/components/live-search";
import { SearchIcon } from "@binah/ui/components/nav-icons";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { SearchDrawerTrigger } from "@/components/search/search-drawer-trigger";
import { useLiveSearchSource } from "@/components/search/use-live-search";
import { routes } from "@/lib/navigation";

export type HeroSearchLabels = { label: string; placeholder: string; submit: string };

/**
 * The hero's own search (boards Main, Accueil-mobile), with the live results (story 06-05).
 *
 * - Computer: the field, and the bar's dropdown under it (its right edge on the field's,
 *   the page's edge). `data-hero-search`: the bar's search waits until this one has gone
 *   under the bar (epic 01). A plain GET form: without JavaScript it still opens the results.
 * - Phone: the same pill is only a trigger (decision of 30/11/2026): it opens the page's search
 *   drawer (the bar's), the field and its results inside. Without JavaScript it links to the
 *   search page.
 *
 * The copy comes from the server (the `home` messages are not sent to the browser).
 */
export function HeroSearch({ labels }: { labels: HeroSearchLabels }) {
  const live = useLiveSearchSource();
  const pill = "flex h-16 items-center gap-3 rounded-full py-2 pr-2 pl-[22px] glass";
  const submitClass = "h-12 rounded-full px-5 text-[14.5px]";
  const submit = buttonVariants({ className: submitClass });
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
            <Label htmlFor="hero-q" className="sr-only">
              {labels.label}
            </Label>
            <InputGroupInput
              {...field.input}
              id="hero-q"
              name="q"
              type="search"
              required
              placeholder={labels.placeholder}
              className="h-auto min-w-0 p-0 text-[15.5px] text-ink placeholder:text-muted md:text-[15.5px]"
            />
            <Button type="submit" className={submitClass}>
              {labels.submit}
            </Button>
          </form>
        )}
      </LiveSearch>
      <SearchDrawerTrigger label={labels.label} slot="hero-search-trigger" className={cn(pill, "no-underline desktop:hidden", focusRing)}>
        <SearchIcon size={20} className="shrink-0 text-ink" />
        <span className="min-w-0 flex-1 truncate text-[15.5px] text-muted">{labels.placeholder}</span>
        <span aria-hidden="true" className={cn(submit, "pointer-events-none")}>
          {labels.submit}
        </span>
      </SearchDrawerTrigger>
    </>
  );
}
