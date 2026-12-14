import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// The top loading bar (story 16-02) is faked everywhere: the real one is a global NProgress whose
// timers would outlive a file's jsdom. `top-loader.test.tsx` unmocks it and finishes it itself.
vi.mock("nextjs-toploader", async () => (await import("./top-loader-mock")).topLoaderModule);

// findBy*/waitFor give up after 1 s by default: too short for focus moved in an effect on a
// loaded CI runner (05/12). Assertions are unchanged; they only get time to become true.
configure({ asyncUtilTimeout: 5_000 });

// jsdom n'implémente ni `matchMedia` ni `ResizeObserver`, utilisés par les
// modales des overlays (Dialog/Drawer).
if (typeof window !== "undefined") {
  if (!window.matchMedia) {
    window.matchMedia = (query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList;
  }
  // cmdk (the shadcn `Command` of the checkout's district combobox) scrolls its active row into view.
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
}

afterEach(async () => {
  cleanup();
  (await import("./top-loader-mock")).forgetAnswers();
});

// jsdom has no pointer capture; vaul calls it when a press starts inside a drawer (the search drawer).
if (typeof Element !== "undefined" && !Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.hasPointerCapture = () => false;
}
