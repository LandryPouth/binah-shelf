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

/** On a page read screen by screen, the bars come back once it has stood still this long (ms). */
export const BACK_AFTER = 450;
/** The line, in px from the top, whose section gives the bars their colour: the middle of a phone's top bar. */
const TONE_AT = 30;

/** The colour the section under the top bar asks of the bars (`data-bar-tone="dark|white"` on the section), if any. */
function toneUnderBar(): string | undefined {
  for (const section of document.querySelectorAll<HTMLElement>("main [data-bar-tone]")) {
    const { top, bottom } = section.getBoundingClientRect();
    if (top <= TONE_AT && bottom > TONE_AT) return section.dataset.barTone;
  }
}

/** That page: the home, its hero at the top. */
const BY_SCREENS = "[data-slot=home-hero]";
/** From here the top bar is a computer's, without a surface over the home's sections. */
const WIDE_BAR = "(min-width: 701px)";
/** How far (px) a section may be from the screen's top and still count as standing on it. */
const STANDS = 4;

/** Whether a section of the home starts right at the screen's top: its own margins keep its words clear of the bar. */
function standsWhole(): boolean {
  if (!document.querySelector(BY_SCREENS)) return false;
  return [...document.querySelectorAll("main > section")].some((section, index) => index > 0 && Math.abs(section.getBoundingClientRect().top) <= STANDS);
}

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
 * frame, writes these attributes on `<html>`, which each bar reads in CSS
 * (`[html[data-bars-hidden]_&]:…`), as `data-footer-on` already is:
 * - `data-scrolled`: past SCROLLED_FROM px;
 * - `data-bars-hidden`: the reader is going down (`nextBarsState`), the top bar steps aside (a phone's tab bar stays);
 * - `data-bar-tone`: the colour the section under the top bar asks of it (tokens.css, `bar-dark:`);
 * - `data-bar-clear`: on a computer, a section of the home stands whole on the screen: the bar has no surface (`bar-clear:`);
 * - `data-away`: far enough down to offer the way back up (`nextAway`).
 * On the home, whose sections are a screen each, going up to get the bars back would mean leaving the section: there they
 * come back by themselves when the page stops (owner, 01/01/2027); on a computer they also wait for that going up, so that
 * no word of a section ever passes under the words of a bar without a surface.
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
    let rest: ReturnType<typeof setTimeout> | undefined;
    const atRest = () => {
      if (!state.hidden || !document.querySelector(BY_SCREENS)) return;
      state = { hidden: false, turnAt: state.last, last: state.last };
      toggle("data-bars-hidden", false);
    };
    const wide = window.matchMedia?.(WIDE_BAR);
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const moved = y !== state.last;
      state = nextBarsState(state, y);
      if (moved && y > ALWAYS_SHOWN_ABOVE && wide?.matches && document.querySelector(BY_SCREENS)) state = { ...state, hidden: true };
      toggle("data-bar-clear", standsWhole());
      away = nextAway(away, y, window.innerHeight);
      toggle("data-scrolled", y > SCROLLED_FROM);
      toggle("data-bars-hidden", hideBars && state.hidden);
      toggle("data-away", away);
      const tone = toneUnderBar();
      if (tone) document.documentElement.setAttribute("data-bar-tone", tone);
      else document.documentElement.removeAttribute("data-bar-tone");
    };
    const onScroll = () => {
      clearTimeout(rest);
      rest = setTimeout(atRest, BACK_AFTER);
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    // What streams in above moves the sections without a scroll: the colour is read again.
    const grown = typeof ResizeObserver === "function" ? new ResizeObserver(() => { if (!frame) frame = requestAnimationFrame(update); }) : null;
    grown?.observe(document.body);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      grown?.disconnect();
      clearTimeout(rest);
      if (frame) cancelAnimationFrame(frame);
      for (const name of ["data-scrolled", "data-bars-hidden", "data-away", "data-bar-tone", "data-bar-clear"]) document.documentElement.removeAttribute(name);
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
