import type { Cart } from "@binah/openapi-client";
import { useEffect, useRef, useState } from "react";
import { type CartFailure, putCartItem } from "./cart";

/** What a line's stepper does with the answers, read when each answer comes. */
export type LineHandlers = {
  /** A run begins: a request is about to go (the page holds the order until `settled`). */
  started: () => void;
  /** The API set the line: the cart as it now is. */
  answered: (cart: Cart) => void;
  /** The quantity still wanted was refused; the stepper is back to the last one saved. */
  refused: (failure: CartFailure) => void;
  /** The run is over: every tap is sent. */
  settled: () => void;
};

/**
 * One line's quantity on `/cart` (story 07-02, 06-06's pattern of `shelf-sync.ts`): one request
 * at a time for the line, so two puts never race; taps while one is on its way only move the
 * quantity wanted, sent once it settles (the last tap wins, sent once). Returns the quantity to
 * show (the reader's last tap), the setter, and whether a request is on its way (the line's
 * « Retirer » waits for it, review 2). When the page's quantity (`serverQuantity`) changes while
 * nothing is on its way, it wins.
 */
export function useLineQuantity(listingId: string, serverQuantity: number, handlers: LineHandlers): [number, (quantity: number) => void, boolean] {
  const [shown, setShown] = useState(serverQuantity);
  const [running, setRunning] = useState(false);
  const line = useRef({ confirmed: serverQuantity, wanted: serverQuantity, running: false });
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  useEffect(() => {
    if (line.current.running) return;
    line.current.confirmed = serverQuantity;
    line.current.wanted = serverQuantity;
    setShown(serverQuantity);
  }, [serverQuantity]);

  async function run() {
    const state = line.current;
    state.running = true;
    setRunning(true);
    latest.current.started();
    try {
      while (state.wanted !== state.confirmed) {
        const target = state.wanted;
        const outcome = await putCartItem(listingId, target);
        if (outcome.ok) {
          state.confirmed = target;
          latest.current.answered(outcome.cart);
        } else if (state.wanted === target) {
          state.wanted = state.confirmed;
          setShown(state.confirmed);
          latest.current.refused(outcome);
        }
      }
    } finally {
      state.running = false;
      setRunning(false);
      latest.current.settled();
    }
  }

  function want(quantity: number) {
    line.current.wanted = quantity;
    setShown(quantity);
    if (!line.current.running) void run();
  }

  return [shown, want, running];
}
