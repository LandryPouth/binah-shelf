import { useEffect, useSyncExternalStore } from "react";

/**
 * The navigation's bag count in the browser (story 07-02). The server reads it for the first
 * paint (`GET /v1/cart/count` in the reader layout); every cart answer then says the count the
 * API holds (`setCartCount`), so the bag follows an add, a change or a removal without a reload.
 * No polling.
 *
 * `basis` is the server's word when the answer came: the answer is shown while the server still
 * says that (the layout not refreshed yet); once the server says something else, it is newer and
 * wins, and the answer is dropped (so a later account never sees an earlier one's count).
 */
type Entry = { basis: number | null; value: number };

let entry: Entry | null = null;
/** The server's last word, as the bars last rendered it; `null` signed out or before any render. */
let server: number | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The count to show when the server says `serverCount` (`null`: signed out, no count). */
export function cartCountState(serverCount: number | null): number | null {
  if (serverCount === null) return null;
  return entry !== null && entry.basis === serverCount ? entry.value : serverCount;
}

/** The bag's count for a bar, re-read on every cart answer. */
export function useCartCount(serverCount: number | null): number | null {
  useEffect(() => {
    server = serverCount;
    // The server caught up, or the reader signed out: the answer has nothing more to say.
    if (entry !== null && entry.basis !== serverCount) {
      entry = null;
      notify();
    }
  }, [serverCount]);
  return useSyncExternalStore(
    subscribe,
    () => cartCountState(serverCount),
    () => serverCount,
  );
}

/** A cart answer's count (`Cart.count`): what the API holds now. */
export function setCartCount(count: number) {
  entry = { basis: server, value: count };
  notify();
}

/** A fresh store, as a new tab has; for tests. */
export function resetCartCount() {
  entry = null;
  server = null;
  notify();
}
