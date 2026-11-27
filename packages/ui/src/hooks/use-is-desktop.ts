import { useSyncExternalStore } from "react";

/**
 * Above 700 px the app shows its desktop layout: an Overlay is a Dialog there and a
 * Drawer at ≤ 700 px (docs/design/tokens.md, `breakpoint-mobile`). Same threshold as
 * the `desktop:` Tailwind variant (701 px).
 */
export const DESKTOP_QUERY = "(min-width: 701px)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * `true` on a wide viewport. The server and the first client render assume mobile
 * (the app is mobile first, and closed overlays render nothing anyway), then React
 * re-renders with the real value: no hydration mismatch, and a resize while an
 * overlay is open switches its mode in place.
 */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
}
