import { stopClick } from "@binah/ui/lib/stop-click";
import { useSyncExternalStore } from "react";

/**
 * Whether the phone's search drawer is open (story 06-05). One drawer per page, mounted with
 * the reader's top bar (`ReaderTopNav`); every search entry of a phone is only a trigger for
 * it (decision of 30/11/2026): the bar's magnifier, the dock's « Chercher », the home's hero
 * pill, the idle search page's bar. A tab-wide value, so entries in unrelated components open
 * the same drawer.
 */
let open = false;
const listeners = new Set<() => void>();

export function setSearchDrawerOpen(next: boolean): void {
  if (open === next) return;
  open = next;
  for (const listener of listeners) listener();
}

export const openSearchDrawer = () => setSearchDrawerOpen(true);
export const closeSearchDrawer = () => setSearchDrawerOpen(false);

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

/** The drawer's state; closed on the server and at hydration. */
export function useSearchDrawerOpen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => open,
    () => false,
  );
}

/**
 * A click that should open the drawer instead of following its link (not a new tab, not a
 * download). Held with `stopClick`, so the top loading bar does not start on it (story 16-02).
 */
export function opensSearchDrawer(event: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; preventDefault: () => void; nativeEvent?: Event }): boolean {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  stopClick(event);
  openSearchDrawer();
  return true;
}
