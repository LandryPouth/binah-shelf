"use client";

import type { ReactNode } from "react";
import { useScrolled } from "../hooks/use-scrolled.ts";
import { cn } from "../lib/utils.ts";

/**
 * The `<header>` of every navigation bar (reader, seller, admin), on every page: at the
 * top of the page it has no surface and no rule, so the bar and the page read as one
 * block; once the page scrolls it comes off as glass (`glass-bar`). When the footer
 * fills the screen (`data-footer-on`, set by `ColophonFrame`) it steps aside, past its
 * own shadow, and comes back on focus.
 */
export function BarFrame({ slot, className, children }: { slot: string; className?: string; children: ReactNode }) {
  const over = !useScrolled();
  return (
    <header
      data-slot={slot}
      data-over={over ? "" : undefined}
      className={cn(
        "sticky top-0 z-50 transition-[background-color,box-shadow,backdrop-filter,translate] duration-300 motion-reduce:transition-none",
        "[html[data-footer-on]_&]:-translate-y-[calc(100%+32px)] [html[data-footer-on]_&]:focus-within:translate-y-0",
        over ? "bg-transparent shadow-none" : "glass-bar",
        className,
      )}
    >
      {children}
    </header>
  );
}
