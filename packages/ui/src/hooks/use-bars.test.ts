import { act, render, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextAway } from "../components/back-to-top.tsx";
import { ALWAYS_SHOWN_ABOVE, BarsState, type BarsState as State, INITIAL_BARS, nextBarsState, useHtmlFlag } from "./use-bars.ts";

/** The state after scrolling through `positions`, from the top. */
const through = (positions: number[], from: State = INITIAL_BARS) => positions.reduce(nextBarsState, from);

describe("nextBarsState", () => {
  it("going down more than 12 px past the last turn hides the bars; 12 px does not", () => {
    // Under 150 px nothing hides, however far down from the top.
    expect(through([100, 140]).hidden).toBe(false);
    const turned = through([400, 300]); // down, then up: a turn at 400, shown again
    expect(turned).toEqual({ hidden: false, turnAt: 400, last: 300 });
    expect(through([312], turned).hidden).toBe(false); // 12 px down past the turn at 300
    expect(through([313], turned).hidden).toBe(true); // 13 px
  });

  it("any move up shows them again, and they stay hidden while the page keeps going down", () => {
    const hidden = through([200, 400, 600]);
    expect(hidden.hidden).toBe(true);
    expect(through([900, 1400], hidden).hidden).toBe(true);
    expect(through([599], hidden).hidden).toBe(false);
  });

  it("never hidden near the top, whatever the direction", () => {
    const hidden = through([200, 800]);
    expect(hidden.hidden).toBe(true);
    expect(through([ALWAYS_SHOWN_ABOVE], hidden).hidden).toBe(false);
    expect(through([0, 120, 140, 150]).hidden).toBe(false);
  });

  it("a position read twice changes nothing (a frame without a move)", () => {
    const hidden = through([200, 800]);
    expect(nextBarsState(hidden, 800)).toEqual(hidden);
    const shown = through([800, 500]);
    expect(nextBarsState(shown, 500)).toEqual(shown);
  });

  it("an overscroll above the top (iOS rubber band) reads as the top", () => {
    expect(nextBarsState(through([200, 800]), -40)).toMatchObject({ hidden: false, last: 0 });
  });
});

describe("nextAway (the way back up, shared with the shell's pill)", () => {
  it("from 1.5 screens down, and only gone above 1 screen", () => {
    expect(nextAway(false, 1266, 844)).toBe(false);
    expect(nextAway(false, 1267, 844)).toBe(true);
    expect(nextAway(true, 900, 844)).toBe(true);
    expect(nextAway(true, 843, 844)).toBe(false);
  });
});

describe("BarsState (mounted once by the shell)", () => {
  afterEach(() => {
    for (const name of ["data-scrolled", "data-bars-hidden", "data-away"]) document.documentElement.removeAttribute(name);
  });
  const scrollTo = async (y: number) => {
    Object.defineProperty(window, "scrollY", { value: y, configurable: true });
    await act(async () => {
      window.dispatchEvent(new Event("scroll"));
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    });
  };

  it("writes the scroll state on <html> for every bar to read, and takes it back when unmounted", async () => {
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    await scrollTo(0);
    const { unmount } = render(createElement(BarsState));
    const html = document.documentElement;
    expect(html.hasAttribute("data-scrolled")).toBe(false);
    await scrollTo(400);
    expect(html.hasAttribute("data-scrolled")).toBe(true);
    expect(html.hasAttribute("data-bars-hidden")).toBe(true);
    expect(html.hasAttribute("data-away")).toBe(false);
    await scrollTo(1300);
    expect(html.hasAttribute("data-away")).toBe(true);
    await scrollTo(1250);
    expect(html.hasAttribute("data-bars-hidden")).toBe(false);
    expect(html.hasAttribute("data-away")).toBe(true);
    unmount();
    expect(html.hasAttribute("data-scrolled") || html.hasAttribute("data-away")).toBe(false);
  });
});

describe("the scroll state, read where it is written", () => {
  afterEach(() => {
    for (const name of ["data-scrolled", "data-bars-hidden", "data-away"]) document.documentElement.removeAttribute(name);
  });
  const scrollTo = async (y: number) => {
    Object.defineProperty(window, "scrollY", { value: y, configurable: true });
    await act(async () => {
      window.dispatchEvent(new Event("scroll"));
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    });
  };

  it("useHtmlFlag follows an attribute of <html> as it comes and goes", async () => {
    const { result } = renderHook(() => useHtmlFlag("data-away"));
    expect(result.current).toBe(false);
    await act(async () => document.documentElement.setAttribute("data-away", ""));
    expect(result.current).toBe(true);
    await act(async () => document.documentElement.removeAttribute("data-away"));
    expect(result.current).toBe(false);
  });

  it("useHtmlFlag keeps one observer across renders (review 06-02 round 3)", () => {
    let made = 0;
    const Real = window.MutationObserver;
    vi.stubGlobal(
      "MutationObserver",
      class extends Real {
        constructor(callback: MutationCallback) {
          super(callback);
          made += 1;
        }
      },
    );
    const { rerender, unmount } = renderHook(() => useHtmlFlag("data-scrolled"));
    rerender();
    rerender();
    rerender();
    expect(made).toBe(1);
    unmount();
    vi.unstubAllGlobals();
  });

  it("a shell whose bars never step aside (the admin's) still gets the glass and the way back up", async () => {
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    await scrollTo(0);
    render(createElement(BarsState, { hideBars: false }));
    await scrollTo(1300);
    const html = document.documentElement;
    expect(html.hasAttribute("data-scrolled")).toBe(true);
    expect(html.hasAttribute("data-away")).toBe(true);
    expect(html.hasAttribute("data-bars-hidden")).toBe(false);
  });
});
