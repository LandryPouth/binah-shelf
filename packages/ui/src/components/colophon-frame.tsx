"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * The `<footer>` of `SiteFooter`, the only part that runs in the browser (the rest stays
 * a server component, so the app can hand it its `Link`). It watches how much of the
 * screen the footer covers:
 *
 * - `data-shown` once it has come into view: its `[data-colophon]` pieces start playing
 *   (tokens.css pauses them until then);
 * - `data-footer-on` on `<html>` while it fills most of the screen: the top bar and the
 *   tab bar step aside.
 */

/** Share of the screen the panel covers to count as "the footer is the screen". */
const ON_SCREEN = 0.6;
/** Share of the screen it covers before its animation plays. */
const IN_VIEW = 0.2;
const STEPS = Array.from({ length: 21 }, (_, index) => index / 20);

export function ColophonFrame({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const footer = ref.current;
    if (!footer) return;
    if (typeof IntersectionObserver !== "function") {
      setShown(true);
      return;
    }
    const root = document.documentElement;
    const observer = new IntersectionObserver(
      (entries) => {
        // A fast scroll delivers several readings at once: only the last one counts.
        const entry = entries.at(-1);
        if (!entry) return;
        const screen = entry.rootBounds?.height || window.innerHeight;
        const covered = entry.intersectionRect.height;
        if (covered >= screen * IN_VIEW) setShown(true);
        root.toggleAttribute("data-footer-on", covered >= screen * ON_SCREEN);
      },
      { threshold: STEPS },
    );
    observer.observe(footer);
    return () => {
      observer.disconnect();
      root.removeAttribute("data-footer-on");
    };
  }, []);
  return (
    <footer ref={ref} data-slot="site-footer" data-shown={shown ? "" : undefined} className={className}>
      {children}
    </footer>
  );
}
