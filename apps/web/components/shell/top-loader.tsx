"use client";

import NextTopLoader from "nextjs-toploader";
import { useSyncExternalStore } from "react";

/** The accent of packages/ui tokens.css, never a raw hex (story 16-02). */
export const TOP_LOADER_COLOR = "var(--color-accent)";
export const TOP_LOADER_HEIGHT = 3;
/**
 * Above the glass header, sheets and dialogs (`z-50`) and the toaster: packages/ui has no
 * z-index scale, so the library's own value stays, the highest of the app.
 */
export const TOP_LOADER_Z_INDEX = 1600;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function prefersReducedMotion(): boolean {
  return window.matchMedia?.(REDUCED_MOTION).matches ?? false;
}

function onReducedMotionChange(changed: () => void): () => void {
  const query = window.matchMedia?.(REDUCED_MOTION);
  query?.addEventListener("change", changed);
  return () => query?.removeEventListener("change", changed);
}

/**
 * The thin accent bar along the top of the app (story 16-02, owner 13/12): it runs from the
 * tap on an in-app link (the library's own document listener: external links, `target=_blank`,
 * downloads, hash links and modified clicks are left alone), from `useRouter().push|replace`
 * (`i18n/navigation.tsx`) and from `useTrackLoading` around an action, and completes when the
 * page or the action is done. Hidden from screen readers; it never takes input. With reduced
 * motion, the bar still appears and completes, without the crawl and the glow.
 */
export function TopLoader() {
  const reduced = useSyncExternalStore(onReducedMotionChange, prefersReducedMotion, () => false);
  return (
    <NextTopLoader
      // The library reads its settings once, on mount: a new key mounts it again with the
      // reader's motion preference, known only after hydration.
      key={reduced ? "reduced-motion" : "motion"}
      color={TOP_LOADER_COLOR}
      height={TOP_LOADER_HEIGHT}
      showSpinner={false}
      zIndex={TOP_LOADER_Z_INDEX}
      crawl={!reduced}
      shadow={reduced ? false : undefined}
      speed={reduced ? 0 : 200}
      // The library's bar without its spinner. `role="bar"` is NProgress's selector, not ARIA:
      // the bar is hidden from screen readers, which keep the pages' own live regions.
      template={'<div class="bar" role="bar" aria-hidden="true"><div class="peg"></div></div>'}
    />
  );
}
