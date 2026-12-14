"use client";

import NextTopLoader from "nextjs-toploader";
import { useLayoutEffect, useSyncExternalStore } from "react";

/** The accent of packages/ui tokens.css, never a raw hex (story 16-02). */
export const TOP_LOADER_COLOR = "var(--color-accent)";
export const TOP_LOADER_HEIGHT = 3;
/**
 * Above the glass header, sheets and dialogs (`z-50`): packages/ui has no z-index scale, so the
 * library's own value stays. Sonner's toasts sit higher still, which is fine: a toast never
 * covers the top edge where the bar runs.
 */
export const TOP_LOADER_Z_INDEX = 1600;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function prefersReducedMotion(): boolean {
  return window.matchMedia?.(REDUCED_MOTION).matches ?? false;
}

const noChange = () => () => {};

/**
 * A link click the bar must leave dark (spec, « Links »): a new tab or window (modifier key,
 * `target` other than `_self`), a download, or the page's own address, a hash on it included.
 * The library would still start and finish the bar on most of these (a visible flash), and on a
 * same-host download start it with nothing to finish it.
 */
export function leavesBarDark(event: MouseEvent): boolean {
  const anchor = event.target instanceof Element ? event.target.closest("a") : null;
  if (!(anchor instanceof HTMLAnchorElement) || !anchor.href) return false;
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return true;
  const target = anchor.getAttribute("target");
  if (target && target !== "_self") return true;
  if (anchor.hasAttribute("download")) return true;
  const to = new URL(anchor.href, window.location.href);
  const here = new URL(window.location.href);
  return to.origin === here.origin && to.pathname === here.pathname && to.search === here.search;
}

/**
 * Stops those clicks before the library's own document listener, added after this one. A
 * `target="_self"` link is an ordinary link, but the library takes any non-empty `target` for a
 * new tab (a flash instead of a bar): the attribute is dropped, which changes nothing else since
 * `_self` is the default (review round 2, P3).
 */
function holdDarkClicks(event: MouseEvent) {
  if (leavesBarDark(event)) {
    event.stopImmediatePropagation();
    return;
  }
  const anchor = event.target instanceof Element ? event.target.closest("a") : null;
  if (anchor?.getAttribute("target") === "_self") anchor.removeAttribute("target");
}

function onReducedMotionChange(changed: () => void): () => void {
  const query = window.matchMedia?.(REDUCED_MOTION);
  query?.addEventListener("change", changed);
  return () => query?.removeEventListener("change", changed);
}

/**
 * The thin accent bar along the top of the app (story 16-02, owner 13/12): it runs from the
 * tap on an in-app link (the library's own document listener; external links, new tabs, modified
 * clicks, downloads and the page's own address, hash links included, stay dark through
 * `leavesBarDark`; a link that only opens something holds its click with `stopClick` of
 * packages/ui), from `useRouter().push|replace`
 * (`i18n/navigation.tsx`) and from `useTrackLoading` around an action, and completes when the
 * page or the action is done. Hidden from screen readers; it never takes input. With reduced
 * motion, the bar still appears and completes, without the crawl and the glow.
 */
export function TopLoader() {
  const reduced = useSyncExternalStore(onReducedMotionChange, prefersReducedMotion, () => false);
  // Mounted only once hydrated: the library reads its settings once, on mount, and the reader's
  // motion preference is known only in the browser, so the first mount already has it.
  const hydrated = useSyncExternalStore(noChange, () => true, () => false);
  // A layout effect runs before every passive one, the library's included: this listener comes
  // first on the document, ahead of the library's (and of its own mount after a remount).
  useLayoutEffect(() => {
    document.addEventListener("click", holdDarkClicks);
    return () => document.removeEventListener("click", holdDarkClicks);
  }, []);
  if (!hydrated) return null;
  return (
    <NextTopLoader
      // A preference changed while the page is open mounts the library again with it. Each mount
      // wraps `history.pushState` / `replaceState` once more (the library never unwraps them):
      // harmless, since finishing the bar twice is finishing it once, and rare.
      key={reduced ? "reduced-motion" : "motion"}
      color={TOP_LOADER_COLOR}
      height={TOP_LOADER_HEIGHT}
      showSpinner={false}
      zIndex={TOP_LOADER_Z_INDEX}
      showForHashAnchor={false}
      crawl={!reduced}
      shadow={reduced ? false : undefined}
      speed={reduced ? 0 : 200}
      // The library's bar without its spinner. `role="bar"` is NProgress's selector, not ARIA:
      // the bar is hidden from screen readers, which keep the pages' own live regions.
      template={'<div class="bar" role="bar" aria-hidden="true"><div class="peg"></div></div>'}
    />
  );
}
