import type { MouseEvent, ReactNode } from "react";
import { focusRing } from "../lib/focus.ts";
import { stopClick } from "../lib/stop-click.ts";
import { cn } from "../lib/utils.ts";
import type { LinkComponent } from "../lib/link.ts";
import { Signet, currentAttr, countPillClass, signetLabelClass } from "./signet.tsx";

/**
 * The thumb tab bar of the mobile boards (`Tabbar` for readers, `SellerTabbar` for
 * sellers, "signet" version of 27/11): five items, the current one marked
 * `aria-current="page"` with the signet and a serif italic label, an optional count
 * pill in the accent. Fixed at the bottom above the safe area, hidden from 701 px
 * where the top bar carries the navigation. Readers and sellers share it.
 */
export type TabBarItem = {
  key: string;
  href: string;
  label: string;
  icon: ReactNode;
  /** Shown as an accent pill when above 0. */
  count?: number;
  /** Read after the label when `count` is shown, e.g. ", 2 livres". */
  countLabel?: string;
  /**
   * The tab opens a dialog instead of a page (the reader's « Chercher » opens the search
   * drawer, story 06-05): called on a plain click, which then does not follow `href`. A click
   * with a modifier, or no JavaScript, still opens `href`. `aria-current` stays the page's.
   */
  onOpen?: () => void;
};

export type TabBarProps = {
  items: TabBarItem[];
  active?: string;
  /** Accessible name of the `<nav>`, e.g. "Navigation mobile". */
  label: string;
  /** The URL's path: `aria-current` says "page" only on the item's own page. */
  currentPath?: string;
  linkAs?: LinkComponent;
};

export function TabBar({ items, active, label, currentPath, linkAs: A = "a" }: TabBarProps) {
  return (
    <nav
      data-slot="tab-bar"
      aria-label={label}
      className={cn(
        // A floating pill, 16 px off the screen's edges, no wider than a phone (user, 2026-11-30).
        // 12 px inside on the sides: the first and last tabs' signet hangs from the straight part
        // of the top edge, never from the curve. `overflow-hidden`: the signet drops in from that
        // edge (bs-signet), clipped by the pill's outline, never seen outside it.
        "fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 mx-auto flex h-[68px] max-w-[420px] items-stretch gap-0.5 overflow-hidden px-3 py-1.5",
        "rounded-full glass",
        // The footer fills the screen, or the reader goes down a page (`data-bars-hidden`, story
        // 06-02): the tab bar slides away (260 ms ease-in), and springs back (420 ms) when the
        // reader goes up, or on focus. With less motion it fades instead of sliding.
        "transition-[translate,opacity] duration-[260ms] ease-in",
        "[html:not([data-bars-hidden]):not([data-footer-on])_&]:duration-[420ms] [html:not([data-bars-hidden]):not([data-footer-on])_&]:ease-(--ease-spring)",
        // A focus inside brings it back: chained to each state, which outranks a plain `focus-within:`.
        "[html[data-footer-on]_&]:translate-y-[calc(100%+2rem+env(safe-area-inset-bottom))] [html[data-footer-on]_&]:focus-within:translate-y-0",
        "[html[data-bars-hidden]_&]:translate-y-[calc(100%+2rem+env(safe-area-inset-bottom))] [html[data-bars-hidden]_&]:focus-within:translate-y-0",
        "motion-reduce:transition-opacity motion-reduce:duration-150 motion-reduce:ease-linear",
        "motion-reduce:[html[data-bars-hidden]_&]:translate-y-0 motion-reduce:[html[data-bars-hidden]_&]:opacity-0 motion-reduce:[html[data-bars-hidden]_&]:focus-within:opacity-100",
        // Faded in place, it must not take a tap meant for the page under it (review 06-02 round 2);
        // not `invisible`, which would stop a focus from bringing it back.
        "motion-reduce:[html[data-bars-hidden]_&]:pointer-events-none motion-reduce:[html[data-bars-hidden]_&]:focus-within:pointer-events-auto",
        "desktop:hidden",
      )}
    >
      {items.map((item) => {
        const on = item.key === active;
        const counted = Boolean(item.count && item.count > 0);
        return (
          <A
            key={item.key}
            href={item.href}
            aria-current={currentAttr(on, item.href, currentPath)}
            aria-haspopup={item.onOpen ? "dialog" : undefined}
            onClick={
              item.onOpen
                ? (event: MouseEvent) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    stopClick(event);
                    item.onOpen?.();
                  }
                : undefined
            }
            className={cn(
              "relative inline-flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-full text-[10.5px] font-medium no-underline",
              focusRing,
              on ? "text-ink" : "text-muted",
            )}
          >
            {on ? <Signet size="tab" /> : null}
            <span className="relative inline-grid">
              {item.icon}
              {counted ? (
                <span aria-hidden="true" data-count="" className={cn(countPillClass, "absolute -top-1.5 left-[13px]")}>
                  {item.count}
                </span>
              ) : null}
            </span>
            <span className={signetLabelClass(on, "tab")}>
              {item.label}
              {counted && item.countLabel ? <span className="sr-only">{item.countLabel}</span> : null}
            </span>
          </A>
        );
      })}
    </nav>
  );
}
