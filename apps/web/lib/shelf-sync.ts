import { useSyncExternalStore } from "react";
import { type ShelfError, setKept } from "./shelf";

/**
 * The browser's one source of truth for each copy the reader turned (story 06-06): every heart
 * (the book page's, one per width, and the shelf's) reads its copy's state here through the
 * `listingId` it shows now, and taps go through `want`. Nothing holds a component's setter: the
 * store says « changed » and each mounted reader reads its own copy again, so an answer for
 * copy A never moves the heart that has since moved on to copy B.
 *
 * Per copy: `confirmed`, what the API holds as far as we know; `wanted`, the reader's last tap;
 * `basis`, the server's word when that tap was made. One request at a time per copy, so a PUT
 * and a DELETE never race; taps during a request only move `wanted`, sent once it settles.
 */

/** What the component that tapped last does with an answer; read when the answer comes, not before. */
export type SyncHandlers = {
  /** The state still wanted was refused (the copy is back to `confirmed`). */
  refused: (error: ShelfError) => void;
  /** The run settled with the API holding another state than before it: pages cached before it are stale. */
  changed: () => void;
};

type Entry = { confirmed: boolean; wanted: boolean; basis: boolean; running: boolean; handlers: SyncHandlers };

const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
let version = 0;

function notify() {
  version += 1;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The state to show for `listingId` when the server's last word for it is `serverKept`. A run
 * on its way shows the reader's last tap. A settled one shows what the API now holds while the
 * server's word still predates it (the page in the router cache, a refresh not back yet); once
 * the server says something else than `basis`, the server is newer and wins.
 */
export function keptState(listingId: string, serverKept: boolean): boolean {
  const entry = entries.get(listingId);
  if (!entry) return serverKept;
  return entry.running || serverKept === entry.basis ? entry.wanted : serverKept;
}

/** `keptState` for one copy, re-read whenever any copy changes. */
export function useKept(listingId: string, serverKept: boolean): boolean {
  return useSyncExternalStore(
    subscribe,
    () => keptState(listingId, serverKept),
    () => serverKept,
  );
}

/** A number that moves on every change, for a view showing many copies (`/shelf`) to read them again. */
export function useShelfSyncVersion(): number {
  return useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  );
}

/**
 * The reader wants `listingId` `kept`, tapped where the server said `serverKept`. Starts a run,
 * or moves the one on its way (its answers then go to these `handlers`).
 */
export function want(listingId: string, kept: boolean, serverKept: boolean, handlers: SyncHandlers) {
  const running = entries.get(listingId);
  if (running?.running) {
    running.wanted = kept;
    running.handlers = handlers;
    notify();
    return;
  }
  const start = keptState(listingId, serverKept);
  const entry: Entry = { confirmed: start, wanted: kept, basis: serverKept, running: true, handlers };
  entries.set(listingId, entry);
  notify();
  void run(listingId, entry, start);
}

/**
 * Sends `wanted` until the API holds it. A refusal of the state still wanted turns the copy
 * back to `confirmed`; one already tapped over is dropped. Settled, the entry stays only while
 * it says something the server's word does not yet (`keptState`).
 */
async function run(listingId: string, entry: Entry, start: boolean) {
  try {
    while (entry.wanted !== entry.confirmed) {
      const target = entry.wanted;
      const outcome = await setKept(listingId, target);
      if (outcome.ok) entry.confirmed = target;
      else if (entry.wanted === target) {
        entry.wanted = entry.confirmed;
        notify();
        entry.handlers.refused(outcome.error);
      }
    }
  } finally {
    entry.running = false;
    if (entry.confirmed === entry.basis) entries.delete(listingId);
    notify();
    if (entry.confirmed !== start) entry.handlers.changed();
  }
}

/**
 * Drops the settled entries the server has caught up with: `serverKept(id)` is the server's
 * word, or `undefined` when this view does not know it. Changes nothing on screen (`keptState`
 * already shows the server there); it only keeps the map from growing.
 */
export function forgetSettled(serverKept: (listingId: string) => boolean | undefined) {
  for (const [listingId, entry] of entries) {
    const word = serverKept(listingId);
    if (!entry.running && word !== undefined && word !== entry.basis) entries.delete(listingId);
  }
}

/** Tests only: a fresh store, as a new tab has. */
export function resetShelfSync() {
  entries.clear();
  notify();
}
