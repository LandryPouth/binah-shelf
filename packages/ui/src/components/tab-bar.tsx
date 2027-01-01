"use client";

import type { MouseEvent, ReactNode } from "react";
import { useHtmlFlag } from "../hooks/use-bars.ts";
import { focusRing } from "../lib/focus.ts";
import type { LinkComponent } from "../lib/link.ts";
import { stopClick } from "../lib/stop-click.ts";
import { cn } from "../lib/utils.ts";
import { scrollBackToTop } from "./back-to-top.tsx";
import { Button } from "./button.tsx";
import { countPillClass, currentAttr } from "./signet.tsx";
import { TopTabIcon } from "./tab-icons.tsx";

/**
 * A phone's tab bar, drawn as the home's shelf: a fine board from edge to edge, what one can go to standing on it, and
 * under it the names, like the labels of a bookshop's rayons. Always there, at the screen's foot (owner, 01/01/2027). The
 * place one is in is a book of the logo, its blue waves rising from its foot, taller than the shelf: it comes up from behind
 * the board, and goes back down when one leaves. Far down a page that book is the way back up, as the tabs of a phone's own
 * apps are. Hidden from 701 px, where the top bar carries the navigation.
 * Readers and sellers share it.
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
  /** The way back up on the current tab: its short word (« Haut ») and its full name. Left out where the page has its own. */
  top?: { word: string; label: string };
  linkAs?: LinkComponent;
};

/** The logo's waves, the widest first, dark enough for a white icon. */
const WAVES = [
  { r: 62, fill: "fill-logo-wave-2" },
  { r: 48, fill: "fill-logo-wave-3" },
  { r: 34, fill: "fill-logo-wave-4" },
  { r: 19, fill: "fill-logo-wave-5" },
] as const;

/** The book of a tab, behind the board until its tab is the current one (`data-on`). */
function Book() {
  return (
    <span aria-hidden="true" data-slot="tab-book" className="absolute inset-x-0 -top-4 h-[calc(100%+1rem)] overflow-hidden">
      <span className="absolute inset-x-0 top-1 bottom-0 mx-auto w-11.5 translate-y-[calc(100%+4px)] overflow-hidden rounded-t-wall-spine bg-logo-wave-1 ring-[1.5px] ring-surface group-data-on/tab:translate-y-0 motion-safe:transition-[translate] motion-safe:duration-300 motion-safe:ease-in motion-safe:group-data-on/tab:duration-500 motion-safe:group-data-on/tab:ease-[cubic-bezier(.3,.8,.25,1)]">
        <svg viewBox="0 0 46 60" preserveAspectRatio="xMinYMax slice" className="absolute inset-0 size-full">
          {WAVES.map(({ r, fill }) => (
            <circle key={r} className={fill} cx={0} cy={60} r={r} />
          ))}
        </svg>
        {/* The two bands at the head of a spine, as on the home's shelf. */}
        <span className="absolute inset-x-0 top-[6px] h-1 border-y border-paper/50" />
      </span>
    </span>
  );
}

/** What stands on the board: the book behind, the icon before it. */
function Standing({ children }: { children: ReactNode }) {
  return (
    <span className="relative grid h-12 w-full shrink-0 place-items-center pt-0.5 group-data-on/tab:text-paper motion-safe:transition-colors motion-safe:duration-200">
      <Book />
      <span className="relative inline-grid [&_svg]:size-7">{children}</span>
    </span>
  );
}

/** The name under the board. */
const NAME = "grid grow place-items-center leading-4 group-data-on/tab:font-semibold group-data-on/tab:text-accent-strong";

export function TabBar({ items, active, label, currentPath, top, linkAs: A = "a" }: TabBarProps) {
  const away = useHtmlFlag("data-away");
  // Six words (the seller's) do not fit in six equal parts of a small phone: each takes the room of its own.
  const many = items.length > 5;
  const item = cn(
    "group/tab relative inline-flex h-full min-w-0 max-w-[120px] flex-col items-stretch rounded-t-button font-medium text-ink no-underline",
    "focus-visible:-outline-offset-4",
    many ? "flex-auto text-xs" : "flex-1 text-sm",
    focusRing,
  );
  return (
    <nav
      data-slot="tab-bar"
      aria-label={label}
      className={cn(
        // Its glass runs under the phone's own bar; the items stand above it.
        "fixed inset-x-0 bottom-0 z-40 flex h-[calc(var(--tab-bar)-10px)] items-stretch rounded-t-tile justify-center pb-[env(safe-area-inset-bottom)] glass-tabs",
        many ? "px-1" : "px-2",
        // Only on a phone held sideways, whose screen is too low for both, does it leave the footer alone, and come back on focus.
        "transition-[translate] duration-300 ease-out motion-reduce:transition-none",
        "landscape:[html[data-footer-on]_&]:translate-y-[calc(100%+14px)] landscape:[html[data-footer-on]_&]:focus-within:translate-y-0",
        "desktop:hidden",
      )}
    >
      {/* The board, over the feet of what stands on it. */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-12 z-1 h-px bg-accent-deep/35" />
      {items.map(({ key, href, label: name, icon, count = 0, countLabel, onOpen }) => {
        const on = key === active;
        if (on && top && away)
          return (
            <Button key={key} variant="bare" type="button" data-top="" data-on="" aria-label={top.label} onClick={scrollBackToTop} className={item}>
              <Standing>
                <TopTabIcon className="motion-safe:animate-bs-rise" />
              </Standing>
              <span className={NAME}>{top.word}</span>
            </Button>
          );
        return (
          <A
            key={key}
            href={href}
            aria-current={currentAttr(on, href, currentPath)}
            aria-haspopup={onOpen ? "dialog" : undefined}
            onClick={
              onOpen
                ? (event: MouseEvent) => {
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    stopClick(event);
                    onOpen();
                  }
                : undefined
            }
            data-on={on ? "" : undefined}
            className={item}
          >
            <Standing>
              {icon}
              {count > 0 ? (
                <span aria-hidden="true" data-count="" className={cn(countPillClass, "absolute -top-1.5 left-[15px] ring-2 ring-surface")}>
                  {count}
                </span>
              ) : null}
            </Standing>
            <span className={NAME}>
              <span>
                {name}
                {count > 0 && countLabel ? <span className="sr-only">{countLabel}</span> : null}
              </span>
            </span>
          </A>
        );
      })}
    </nav>
  );
}
