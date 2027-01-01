import { act, render, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextAway } from "../components/back-to-top.tsx";
import { ALWAYS_SHOWN_ABOVE, BACK_AFTER, BarsState, type BarsState as State, INITIAL_BARS, nextBarsState, useHtmlFlag } from "./use-bars.ts";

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

describe("on the home, whose sections are a screen each (owner, 01/01/2027)", () => {
  let wide = false;
  const html = document.documentElement;

  const scroll = (y: number) => {
    Object.defineProperty(window, "scrollY", { value: y, configurable: true });
    act(() => {
      window.dispatchEvent(new Event("scroll"));
      vi.advanceTimersByTime(20); // the frame that reads the position
    });
  };

  /** A `<main>` whose sections stand where the test says, in px from the screen's top. */
  const page = (home: boolean, sections: { top: number; tone?: string }[]) => {
    const main = document.createElement("main");
    for (const [index, { top, tone }] of sections.entries()) {
      const section = document.createElement("section");
      if (home && index === 0) section.dataset.slot = "home-hero";
      if (tone) section.dataset.barTone = tone;
      section.getBoundingClientRect = () => ({ top, bottom: top + 800 }) as DOMRect;
      main.append(section);
    }
    document.body.append(main);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    wide = false;
    vi.stubGlobal("matchMedia", () => ({ get matches() { return wide; } }));
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
    for (const name of ["data-scrolled", "data-bars-hidden", "data-away", "data-bar-tone", "data-bar-clear"]) html.removeAttribute(name);
  });

  it("the bars come back by themselves once the page stands still", () => {
    page(true, [{ top: -400 }, { top: 400 }]);
    render(createElement(BarsState));
    scroll(400);
    expect(html.hasAttribute("data-bars-hidden")).toBe(true);
    act(() => void vi.advanceTimersByTime(BACK_AFTER));
    expect(html.hasAttribute("data-bars-hidden")).toBe(false);
  });

  it("elsewhere they wait for the reader to go up", () => {
    page(false, [{ top: -400 }]);
    render(createElement(BarsState));
    scroll(400);
    act(() => void vi.advanceTimersByTime(BACK_AFTER * 2));
    expect(html.hasAttribute("data-bars-hidden")).toBe(true);
  });

  it("on a computer they step aside going up too, never near the top; a phone shows them going up", () => {
    page(true, [{ top: -400 }, { top: 400 }]);
    render(createElement(BarsState));
    scroll(900);
    scroll(500);
    expect(html.hasAttribute("data-bars-hidden")).toBe(false);
    wide = true;
    scroll(300);
    expect(html.hasAttribute("data-bars-hidden")).toBe(true);
    scroll(ALWAYS_SHOWN_ABOVE);
    expect(html.hasAttribute("data-bars-hidden")).toBe(false);
  });

  it("the bar takes the tone of the section under it, and none where no section asks", () => {
    page(false, [{ top: -780, tone: "white" }, { top: 20, tone: "dark" }]);
    render(createElement(BarsState));
    expect(html.getAttribute("data-bar-tone")).toBe("dark");
    document.body.innerHTML = "";
    page(false, [{ top: 200, tone: "dark" }]);
    scroll(40);
    expect(html.hasAttribute("data-bar-tone")).toBe(false);
  });

  it("the bar is clear while a section under the hero stands whole at the screen's top", () => {
    page(true, [{ top: -800 }, { top: 2 }]);
    const { unmount } = render(createElement(BarsState));
    expect(html.hasAttribute("data-bar-clear")).toBe(true);
    document.body.innerHTML = "";
    page(true, [{ top: -700 }, { top: 100 }]);
    scroll(700);
    expect(html.hasAttribute("data-bar-clear")).toBe(false);
    document.body.innerHTML = "";
    page(true, [{ top: 0 }, { top: 800 }]); // the hero itself does not count
    scroll(0);
    expect(html.hasAttribute("data-bar-clear")).toBe(false);
    unmount();
  });
});
