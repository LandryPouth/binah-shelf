import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeBlocks } from "@/components/home/home-blocks";

/** Three blocks of one screen each, laid out by hand (jsdom has no layout), and frames that run at once. */
const SCREEN = 800;
let y = 0;
const scrollTo = vi.fn();
const reducedMotion = { matches: false };

const sections = () => [...document.querySelectorAll("main > section")];
const renderBlocks = () =>
  render(
    <main>
      <section aria-labelledby="accueil-titre">
        <a href="#a-lire">lien</a>
      </section>
      <section aria-labelledby="a-lire" />
      <section aria-labelledby="argent" />
      <HomeBlocks label="Aller à une section" names={{ "a-lire": "De quoi lire", argent: "Votre argent" }} />
    </main>,
  );

describe("the home's blocks, on a computer", () => {
  beforeEach(() => {
    y = 0;
    reducedMotion.matches = false;
    scrollTo.mockReset();
    Object.defineProperty(window, "scrollY", { configurable: true, get: () => y });
    vi.stubGlobal("innerHeight", SCREEN);
    vi.stubGlobal("scrollTo", scrollTo);
    vi.stubGlobal("matchMedia", () => reducedMotion);
    // A glide's frame comes long after its start: it lands at once.
    vi.stubGlobal("requestAnimationFrame", (step: FrameRequestCallback) => {
      step(performance.now() + 10_000);
      return 0;
    });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return { top: sections().indexOf(this) * SCREEN - y, height: SCREEN, bottom: (sections().indexOf(this) + 1) * SCREEN - y } as DOMRect;
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("one key leads to the next block, whole; a key on a link stays the link's", () => {
    renderBlocks();
    expect(fireEvent.keyDown(screen.getByRole("link", { name: "lien" }), { key: " " })).toBe(true);
    expect(scrollTo).not.toHaveBeenCalled();
    // `false`: the browser's own scroll is held back.
    expect(fireEvent.keyDown(document.body, { key: "PageDown" })).toBe(false);
    expect(scrollTo).toHaveBeenLastCalledWith({ top: SCREEN, behavior: "instant" });
  });

  it("with less motion the page scrolls as usual", () => {
    reducedMotion.matches = true;
    renderBlocks();
    expect(fireEvent.keyDown(document.body, { key: "PageDown" })).toBe(true);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("bookmarks name the sections, come in after the hero and lead to one", async () => {
    renderBlocks();
    const bookmarks = screen.getByRole("navigation", { name: "Aller à une section", hidden: true });
    expect(bookmarks).toHaveAttribute("inert");
    y = SCREEN;
    await act(async () => void fireEvent.scroll(window));
    expect(bookmarks).not.toHaveAttribute("inert");
    expect(screen.getByRole("link", { name: "De quoi lire" })).toHaveAttribute("aria-current", "true");
    fireEvent.click(screen.getByRole("link", { name: "Votre argent" }));
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 2 * SCREEN, behavior: "instant" });
  });
});
