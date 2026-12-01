"use client";

import type { ReactNode } from "react";
import { useHtmlFlag } from "../hooks/use-bars.ts";
import { cn } from "../lib/utils.ts";

/**
 * The `<header>` of every navigation bar (reader, seller, admin), on every page: at the
 * top of the page it has no surface and no rule, so the bar and the page read as one
 * block; once the page scrolls it comes off as glass (`glass-bar`). When the footer
 * fills the screen (`data-footer-on`, set by `ColophonFrame`) it steps aside, past its
 * own shadow, and comes back on focus. Going down a page it steps aside too
 * (`data-bars-hidden`, `useBars`), and comes back as soon as the reader goes up, or on focus;
 * the search's band slides with it, by the same translate on the same curve (story 06-02). On
 * the search page the band below carries the shadow, so the two read as one surface.
 */
export function BarFrame({ slot, className, children }: { slot: string; className?: string; children: ReactNode }) {
  // The page's scroll as `useBars` writes it (`data-scrolled`): no listener of its own.
  const over = !useHtmlFlag("data-scrolled");
  return (
    <header
      data-slot={slot}
      data-over={over ? "" : undefined}
      className={cn(
        "sticky top-0 z-50 transition-[background-color,box-shadow,backdrop-filter,translate,opacity] duration-300 ease-out",
        // A focus inside brings it back: chained to each state, which outranks a plain `focus-within:`.
        "[html[data-bars-hidden]_&]:-translate-y-full [html[data-bars-hidden]_&]:focus-within:translate-y-0",
        // Less motion: no slide, the bar fades where it is (150 ms), like the tab bar, and takes
        // no tap while faded; a focus inside brings it back (review 06-02 round 2).
        "motion-reduce:transition-opacity motion-reduce:duration-150 motion-reduce:ease-linear",
        "motion-reduce:[html[data-bars-hidden]_&]:translate-y-0 motion-reduce:[html[data-bars-hidden]_&]:opacity-0 motion-reduce:[html[data-bars-hidden]_&]:pointer-events-none",
        "motion-reduce:[html[data-bars-hidden]_&]:focus-within:opacity-100 motion-reduce:[html[data-bars-hidden]_&]:focus-within:pointer-events-auto",
        "[html[data-footer-on]_&]:-translate-y-[calc(100%+32px)] [html[data-footer-on]_&]:focus-within:translate-y-0",
        over ? "bg-transparent shadow-none" : "glass-bar",
        "[html:has([data-slot=search-band])_&]:shadow-none",
        className,
      )}
    >
      {children}
    </header>
  );
}
