"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * The `<footer>` of `SiteFooter`, the only part that runs in the browser (the rest stays
 * a server component, so the app can hand it its `Link`). It watches how much of the
 * screen the footer covers:
 *
 * - `data-shown` once it has come into view: its `[data-colophon]` pieces start playing
 *   (tokens.css pauses them until then);
 * - `data-shelf-shown` once the drawing at its foot (`colophon-shelf`) is almost wholly
 *   on screen: the drawing waits for that, or it would play below the fold, unseen;
 * - `data-footer-on` on `<html>` while it fills most of the screen: the top bar and the
 *   tab bar step aside (the floating « Haut de page » pill stays: it is the way up);
 * - `data-footer-end` on `<html>` while its last line (`colophon-line`) is on screen: only
 *   then does the pill go down into the room kept under that line. Before, the footer's
 *   links can be at the screen's foot, and the pill stays where it was (review round 3).
 */

/** Share of the screen the panel covers to count as "the footer is the screen". */
const ON_SCREEN = 0.6;
/** Share of the screen it covers before its animation plays. */
const IN_VIEW = 0.2;
/** Share of the drawing's own height on screen before it plays. */
const SHELF_IN_VIEW = 0.8;
const STEPS = Array.from({ length: 21 }, (_, index) => index / 20);

export function ColophonFrame({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(false);
  const [shelfShown, setShelfShown] = useState(false);
  useEffect(() => {
    const footer = ref.current;
    if (!footer) return;
    if (typeof IntersectionObserver !== "function") {
      setShown(true);
      setShelfShown(true);
      return;
    }
    const shelf = footer.querySelector('[data-slot="colophon-shelf"]');
    const line = footer.querySelector('[data-slot="colophon-line"]');
    const root = document.documentElement;
    const observer = new IntersectionObserver(
      (entries) => {
        // A fast scroll delivers several readings at once: only the last one of each counts.
        const last = (target: Element | null) => entries.filter((entry) => entry.target === target).at(-1);
        const panel = last(footer);
        if (panel) {
          const screen = panel.rootBounds?.height || window.innerHeight;
          const covered = panel.intersectionRect.height;
          if (covered >= screen * IN_VIEW) setShown(true);
          root.toggleAttribute("data-footer-on", covered >= screen * ON_SCREEN);
        }
        const end = last(line);
        if (end) root.toggleAttribute("data-footer-end", end.isIntersecting);
        const drawing = last(shelf);
        // Its height, not its ratio: on a phone the drawing is wider than the screen.
        if (drawing && drawing.intersectionRect.height >= drawing.boundingClientRect.height * SHELF_IN_VIEW) setShelfShown(true);
      },
      { threshold: STEPS },
    );
    observer.observe(footer);
    if (shelf) observer.observe(shelf);
    else setShelfShown(true);
    if (line) observer.observe(line);
    return () => {
      observer.disconnect();
      root.removeAttribute("data-footer-on");
      root.removeAttribute("data-footer-end");
    };
  }, []);
  return (
    <footer
      ref={ref}
      data-slot="site-footer"
      data-shown={shown ? "" : undefined}
      data-shelf-shown={shelfShown ? "" : undefined}
      className={className}
    >
      {children}
    </footer>
  );
}
