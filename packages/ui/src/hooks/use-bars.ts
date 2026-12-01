"use client";

import { useEffect, useSyncExternalStore } from "react";

/** From this many screens down, the way back up is offered… */
export const SHOW_FROM = 1.5;
/** …and it only leaves above this one: the gap keeps it from wavering at the edge. */
export const HIDE_BELOW = 1;

/**
 * Whether the page is far enough down to offer the way back. It follows the position,
 * never the direction: a control that came and went at each change of direction would
 * flicker.
 */
export function nextAway(away: boolean, y: number, screen: number): boolean {
  if (y > screen * SHOW_FROM) return true;
  if (y < screen * HIDE_BELOW) return false;
  return away;
}

/** Past this, the page counts as scrolled (`data-scrolled`): the bars take their glass. */
export const SCROLLED_FROM = 8;
/** How far the page must go down past the last turn before the bars step aside. */
export const HIDE_AFTER = 12;
/** Near the top the bars always show: the page's head is right there. */
export const ALWAYS_SHOWN_ABOVE = 150;

/** Where the bars are: hidden or not, the position of the last change of direction, and the last position read. */
export type BarsState = { hidden: boolean; turnAt: number; last: number };

export const INITIAL_BARS: BarsState = { hidden: false, turnAt: 0, last: 0 };

/**
 * The bars after the page moved to `y` (story 06-02): going down more than HIDE_AFTER px
 * past the last turn hides them, any move up shows them, and above ALWAYS_SHOWN_ABOVE px they
 * always show. Pure, so every rule is tested without a browser.
 */
export function nextBarsState(state: BarsState, y: number): BarsState {
  const position = Math.max(0, y);
  // A frame without a move changes nothing.
  if (position === state.last) return state;
  const goingDown = position > state.last;
  const wasGoingDown = state.last >= state.turnAt;
  // A change of direction starts a new run from where it turned.
  const turnAt = goingDown === wasGoingDown ? state.turnAt : state.last;
  if (position <= ALWAYS_SHOWN_ABOVE) return { hidden: false, turnAt, last: position };
  if (!goingDown) return { hidden: false, turnAt, last: position };
  return { hidden: state.hidden || position - turnAt > HIDE_AFTER, turnAt, last: position };
}

const toggle = (name: string, on: boolean) => {
  const html = document.documentElement;
  if (on) html.setAttribute(name, "");
  else html.removeAttribute(name);
};

/**
 * The page's scroll, for every bar at once (story 06-02): one passive listener, read once per
 * frame, writes three attributes on `<html>`, which each bar reads in CSS
 * (`[html[data-bars-hidden]_&]:…`), as `data-footer-on` already is:
 * - `data-scrolled`: past SCROLLED_FROM px;
 * - `data-bars-hidden`: the reader is going down (`nextBarsState`), the nav and tab bar step aside;
 * - `data-away`: far enough down to offer the way back up (`nextAway`).
 * Mounted once, by the shell. A keyboard focus inside a hidden bar brings it back (CSS).
 * `hideBars: false` (the admin's shell) writes the two others only: its bars never step aside.
 * The page's scroll is listened to here and nowhere else; a component that needs one of these
 * states in script reads it with `useHtmlFlag` (review 06-02 round 2: one source).
 */
export function useBars({ hideBars = true }: { hideBars?: boolean } = {}): void {
  useEffect(() => {
    let state: BarsState = { ...INITIAL_BARS, last: window.scrollY, turnAt: window.scrollY };
    let away = false;
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      state = nextBarsState(state, y);
      away = nextAway(away, y, window.innerHeight);
      toggle("data-scrolled", y > SCROLLED_FROM);
      toggle("data-bars-hidden", hideBars && state.hidden);
      toggle("data-away", away);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
      for (const name of ["data-scrolled", "data-bars-hidden", "data-away"]) document.documentElement.removeAttribute(name);
    };
  }, [hideBars]);
}

/** `useBars` as a component, for a server-rendered shell to mount. */
export function BarsState({ hideBars = true }: { hideBars?: boolean }) {
  useBars({ hideBars });
  return null;
}

/**
 * Whether `<html>` carries the attribute `name` (`data-scrolled`, `data-away`…), as `useBars`
 * writes it, followed as it changes. The server and the first paint read « not set ».
 */
export function useHtmlFlag(name: string): boolean {
  return useSyncExternalStore(subscribeTo(name), () => document.documentElement.hasAttribute(name), () => false);
}

/** One subscribe per attribute, kept: a new one each render would rebuild the observer each time. */
const subscribers = new Map<string, (onChange: () => void) => () => void>();
function subscribeTo(name: string) {
  let subscribe = subscribers.get(name);
  if (!subscribe) {
    subscribe = (onChange) => {
      const observer = new MutationObserver(onChange);
      observer.observe(document.documentElement, { attributes: true, attributeFilter: [name] });
      return () => observer.disconnect();
    };
    subscribers.set(name, subscribe);
  }
  return subscribe;
}
