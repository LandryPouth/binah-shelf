"use client";

import { useEffect, useState } from "react";
import { focusRing } from "../lib/focus.ts";
import { cn } from "../lib/utils.ts";

/** From this many screens down, the way back up is offered… */
export const SHOW_FROM = 1.5;
/** …and it only leaves above this one: the gap keeps it from wavering at the edge. */
export const HIDE_BELOW = 1;

/**
 * Whether the page is far enough down to offer the way back. It follows the position,
 * never the direction: a control that came and went at each change of direction would
 * flicker.
 */
export function nextAway(away: boolean, y: number, screen: number): boolean {
  if (y > screen * SHOW_FROM) return true;
  if (y < screen * HIDE_BELOW) return false;
  return away;
}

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
 * The footer's « Haut de page »: a button, not a `#` link, so the address keeps no
 * anchor. It goes up the way the pill does (`scrollBackToTop`).
 */
export function ToTopButton({ label, className }: { label: string; className?: string }) {
  return (
    <button type="button" onClick={scrollBackToTop} className={className}>
      {label}
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M12 19V5M6 11l6-6 6 6" />
      </svg>
    </button>
  );
}

/**
 * The floating glass pill at the bottom centre of the screen: « ↑ Haut de page » once
 * the page is well past its first screen. On a phone it floats above the tab bar. It
 * fades away under the footer (`data-footer-on`, which has its own way up) and behind
 * an open dialog or drawer. When the messaging arrives (epic 07), its « Messages »
 * segment joins this same pill, before the arrow.
 */
export function BackToTop({ label }: { label: string }) {
  const [away, setAway] = useState(false);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setAway((previous) => nextAway(previous, window.scrollY, window.innerHeight));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div
      data-slot="back-to-top"
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-[calc(96px+env(safe-area-inset-bottom))] z-40 flex justify-center desktop:bottom-[calc(24px+env(safe-area-inset-bottom))]",
        "[body:has([role=dialog][data-state=open])_&]:invisible",
      )}
    >
      <button
        type="button"
        onClick={scrollBackToTop}
        inert={!away || undefined}
        tabIndex={away ? 0 : -1}
        data-away={away ? "" : undefined}
        className={cn(
          "group/top inline-flex h-12 items-center gap-2 rounded-full px-5 text-sm font-medium text-ink glass ring-1 ring-ink/15",
          "transition-[translate,opacity,background-color] duration-300 ease-out hover:bg-surface active:translate-y-0.5 motion-reduce:transition-none",
          focusRing,
          away ? "pointer-events-auto translate-y-0 opacity-100" : "translate-y-4 opacity-0",
          // Under the footer, which has its own way up.
          "[html[data-footer-on]_&]:pointer-events-none [html[data-footer-on]_&]:translate-y-4 [html[data-footer-on]_&]:opacity-0",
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
        {label}
      </button>
    </div>
  );
}
