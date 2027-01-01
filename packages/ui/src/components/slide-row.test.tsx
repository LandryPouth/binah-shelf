import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SlideRow } from "./slide-row.tsx";

/** jsdom has no layout: the slider is faked, with the places of the row and of its items given by the test. */
const embla = vi.hoisted(() => ({
  can: { prev: false, next: false },
  slides: [] as HTMLElement[],
  options: [] as unknown[],
  listeners: new Map<string, Set<(api: unknown) => void>>(),
  scrollPrev: vi.fn(),
  scrollNext: vi.fn(),
  scrollTo: vi.fn(),
  api: null as unknown,
}));
vi.mock("embla-carousel-react", () => {
  let root: HTMLElement | null = null;
  const ref = (node: HTMLElement | null) => {
    root = node;
  };
  const api = {
    canScrollPrev: () => embla.can.prev,
    canScrollNext: () => embla.can.next,
    scrollPrev: embla.scrollPrev,
    scrollNext: embla.scrollNext,
    scrollTo: embla.scrollTo,
    on: (name: string, listener: (api: unknown) => void) => {
      if (!embla.listeners.has(name)) embla.listeners.set(name, new Set());
      embla.listeners.get(name)!.add(listener);
    },
    off: (name: string, listener: (api: unknown) => void) => embla.listeners.get(name)?.delete(listener),
    rootNode: () => root!,
    slideNodes: () => [...(root?.firstElementChild?.children ?? [])] as HTMLElement[],
    // Two items to a snap, as `slidesToScroll: "auto"` groups them.
    internalEngine: () => ({ slideRegistry: [[0, 1], [2, 3]] }),
  };
  embla.api = api;
  return {
    default: (options: unknown) => {
      embla.options.push(options);
      return [ref, api];
    },
  };
});
vi.mock("embla-carousel-wheel-gestures", () => ({ WheelGesturesPlugin: () => ({}) }));

const row = (
  <ul>
    <li>un</li>
    <li>deux</li>
    <li>trois</li>
  </ul>
);
const arrow = (side: "previous" | "next") => document.querySelector<HTMLButtonElement>(`[data-slot=carousel-${side}]`)!;
/** The slider says where it stands, as on a drag or a resize. */
const slid = (prev: boolean, next: boolean) => {
  embla.can = { prev, next };
  act(() => {
    for (const listener of embla.listeners.get("select") ?? []) listener(embla.api);
  });
};

beforeEach(() => {
  embla.can = { prev: false, next: true };
  embla.options.length = 0;
  embla.listeners.clear();
  embla.scrollPrev.mockReset();
  embla.scrollNext.mockReset();
  embla.scrollTo.mockReset();
});

describe("SlideRow", () => {
  it("is the row itself in a clipping window: no scroll area, no carousel role, never dragging a drawer", () => {
    render(<SlideRow>{row}</SlideRow>);
    const window = screen.getByRole("list").parentElement!;
    expect(window).toHaveAttribute("data-slot", "carousel-viewport");
    expect(window).toHaveClass("overflow-clip", "[&>*]:flex", "[&>*>*]:flex-none");
    const outer = document.querySelector("[data-slot=slide-row]")!;
    expect(outer).toHaveAttribute("data-vaul-no-drag");
    expect(outer).not.toHaveAttribute("role");
    expect(outer).not.toHaveAttribute("aria-roledescription");
  });

  it("has an arrow on each side, off where nothing waits, out of the tab order and unsaid", () => {
    render(<SlideRow>{row}</SlideRow>);
    expect(arrow("previous")).toBeDisabled();
    expect(arrow("next")).toBeEnabled();
    for (const button of [arrow("previous"), arrow("next")]) {
      expect(button).toHaveAttribute("tabindex", "-1");
      expect(button).toHaveAttribute("aria-hidden", "true");
      // A computer's only, and gone when it leads nowhere.
      expect(button).toHaveClass("hidden", "desktop:inline-flex", "disabled:hidden");
    }
    expect(screen.queryByRole("button")).toBeNull();
    fireEvent.click(arrow("next"));
    expect(embla.scrollNext).toHaveBeenCalledOnce();
    slid(true, false);
    expect(arrow("previous")).toBeEnabled();
    expect(arrow("next")).toBeDisabled();
    fireEvent.click(arrow("previous"));
    expect(embla.scrollPrev).toHaveBeenCalledOnce();
  });

  it("beside a head, both arrows stand at its end and always show, the one with nowhere to go dimmed", () => {
    render(<SlideRow head={<h3>Romans</h3>}>{row}</SlideRow>);
    const head = document.querySelector("[data-slot=slide-row-head]")!;
    expect(head).toContainElement(screen.getByRole("heading", { name: "Romans" }));
    expect(document.querySelectorAll("[data-slot=carousel-previous], [data-slot=carousel-next]")).toHaveLength(2);
    expect(head).toContainElement(arrow("previous"));
    expect(arrow("previous")).toBeDisabled();
    expect(arrow("previous")).toHaveClass("disabled:opacity-35");
    expect(arrow("previous")).not.toHaveClass("disabled:hidden");
  });

  it("on a phone only, a computer gets no arrows and the row does not slide there", () => {
    render(<SlideRow phoneOnly>{row}</SlideRow>);
    expect(arrow("previous")).toBeNull();
    expect(arrow("next")).toBeNull();
    expect(embla.options.at(-1)).toMatchObject({ dragFree: true, breakpoints: { "(min-width: 701px)": { active: false } } });
  });

  it("brings its current item into view when it changes, and leaves a row that already shows it", () => {
    const rects = new Map<string, [number, number]>([["un", [0, 100]], ["deux", [100, 200]], ["trois", [400, 500]]]);
    const measure = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const [left, right] = (this.tagName === "LI" && rects.get(this.textContent!)) || [0, 300];
      return { left, right } as DOMRect;
    });
    const at = (current: string) => (
      <SlideRow current={current}>
        <ul>
          {["un", "deux", "trois"].map((name) => (
            <li key={name} aria-current={name === current ? "true" : undefined}>
              {name}
            </li>
          ))}
        </ul>
      </SlideRow>
    );
    const view = render(at("un"));
    expect(embla.scrollTo).not.toHaveBeenCalled();
    view.rerender(at("trois"));
    // The third item sits in the second snap.
    expect(embla.scrollTo).toHaveBeenCalledExactlyOnceWith(1);
    // A re-render leaves a slid row where the reader left it.
    view.rerender(at("trois"));
    expect(embla.scrollTo).toHaveBeenCalledOnce();
    measure.mockRestore();
  });

  it("a row of words following a selection fades under its arrows, so none is cut by one", () => {
    const { rerender } = render(<SlideRow current="a">{row}</SlideRow>);
    const outer = () => document.querySelector("[data-slot=slide-row]")!;
    expect(outer().className).toContain("mask-image");
    rerender(<SlideRow>{row}</SlideRow>);
    expect(outer().className).not.toContain("mask-image");
  });
});
