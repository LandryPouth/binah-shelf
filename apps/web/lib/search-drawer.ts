import { stopClick } from "@binah/ui/lib/stop-click";
import { useSyncExternalStore } from "react";

/**
 * Whether the site's search panel is open (story 06-05). One per page, mounted with the reader's
 * top bar (`ReaderTopNav`): a modal on a computer, a drawer on a phone. Every place where a reader
 * looks for a book only opens it (owner's request of 01/01/2027): the bar's field, the dock's
 * « Chercher », the home's hero, the idle search page's bar, the empty states' « Chercher un livre ». A tab-wide value, so entries in unrelated components open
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

/** How many search panels are mounted: a page without the reader's bar has none to open. */
let panels = 0;
export function mountSearchPanel(): () => void {
  panels += 1;
  return () => {
    panels -= 1;
  };
}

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
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || panels === 0) return false;
  stopClick(event);
  openSearchDrawer();
  return true;
}
