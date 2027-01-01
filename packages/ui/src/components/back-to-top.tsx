"use client";

import { useHtmlFlag } from "../hooks/use-bars.ts";
import { focusRing } from "../lib/focus.ts";
import { cn } from "../lib/utils.ts";
import { Button } from "./button.tsx";

// The rule of « far down » lives with the one scroll state (`useBars`); re-exported for its users.
export { HIDE_BELOW, nextAway, SHOW_FROM } from "../hooks/use-bars.ts";

/**
 * Back to the top in one glide (a jump when the system asks for less motion), then the
 * focus goes to the page's heading, so the keyboard and screen readers arrive where the
 * eyes do.
 */
export function scrollBackToTop() {
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  window.scrollTo({ top: 0, behavior: reduce ? "instant" : "smooth" });
  const heading = document.querySelector<HTMLElement>("main h1");
  if (!heading) return;
  // A heading is not a control: it takes the focus without a ring.
  if (!heading.hasAttribute("tabindex")) {
    heading.setAttribute("tabindex", "-1");
    heading.classList.add("outline-none");
  }
  heading.focus({ preventScroll: true });
}

/**
 * The floating glass pill at the bottom centre of the screen: « ↑ Haut de page » once
 * the page is well past its first screen, the site's only way back up. Lists continue as
 * the reader scrolls (the search, 06-01), so the footer is no longer where a long page
 * ends: the pill stays over the footer too, and the footer has no button of its own.
 * On a phone it is the arrow alone, at the right, to leave the words of a full-screen section readable; it floats above the tab bar, and goes down into its place only once the
 * footer's last line is on screen (`data-footer-end`), into the room that line keeps below
 * it: never over a footer link, and back up whenever the tab bar returns (a keyboard focus
 * inside it), so the two never overlap. It moves by `translate`, not by `bottom`: no layout
 * on every frame. It hides only behind an open dialog or drawer. Its wrapper lets
 * clicks through (`pointer-events-none`): only the pill itself takes them, so the footer's
 * links around it stay usable. When the messaging arrives (epic 07), its « Messages »
 * segment joins this same pill, before the arrow.
 */
export function BackToTop({ label }: { label: string }) {
  // Far down, as `useBars` writes it (`data-away`): no scroll listener of its own.
  const away = useHtmlFlag("data-away");

  return (
    <div
      data-slot="back-to-top"
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-[calc(var(--tab-bar)+12px)] z-40 flex justify-end px-[18px] desktop:justify-center desktop:bottom-[calc(24px+env(safe-area-inset-bottom))]",
        // On a phone held sideways the tab bar steps aside at the footer: the pill goes down
        // into its place, the room under that line, unless the tab bar is back (focus).
        "transition-[translate] duration-300 ease-out motion-reduce:transition-none",
        "max-desktop:landscape:[html[data-footer-end]:not(:has([data-slot=tab-bar]:focus-within))_&]:translate-y-(--tab-bar-height)",
        "[body:has([role=dialog][data-state=open])_&]:invisible",
        // On a phone the search has its own ↑ beside its filter pill (story 06-02): never two.
        "max-desktop:[body:has([data-slot=search-dock])_&]:hidden",
        // On a phone the current tab is the way back up (`TabBar`): the pill serves the pages that no tab stands for.
        "max-desktop:[body:has([data-slot=tab-bar]_[data-top])_&]:hidden",
        // On a phone it would cover a price or a word of the home's full-screen blocks: it waits for the footer.
        "max-desktop:[html:not([data-footer-on]):has([data-slot=home-hero])_&]:hidden",
        // Over the home's blocks, the bookmarks at the edge lead to its top, and to every block between.
        "wide:[@media(pointer:fine)]:[body:has([data-slot=home-blocks][data-shown])_&]:hidden",
      )}
    >
      <Button
        variant="bare"
        type="button"
        onClick={scrollBackToTop}
        inert={!away || undefined}
        tabIndex={away ? 0 : -1}
        data-away={away ? "" : undefined}
        // Shown, it counts as a bar: the shell's floating notices stay above it.
        data-bottom-bar={away ? "" : undefined}
        className={cn(
          "group/top inline-flex h-12 items-center justify-center gap-2 rounded-full text-sm max-desktop:w-12 desktop:px-5 font-medium text-ink glass",
          "transition-[translate,opacity,background-color] duration-300 ease-out hover:bg-surface active:translate-y-0.5 motion-reduce:transition-none",
          focusRing,
          away ? "pointer-events-auto translate-y-0 opacity-100" : "translate-y-4 opacity-0",
        )}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.25"
          aria-hidden="true"
          className="transition-transform duration-200 group-hover/top:-translate-y-0.5 motion-reduce:transition-none"
        >
          <path d="M12 19V5M6 11l6-6 6 6" />
        </svg>
        <span className="max-desktop:sr-only">{label}</span>
      </Button>
    </div>
  );
}
