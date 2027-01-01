import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BarsState } from "../hooks/use-bars.ts";
import { BackToTop, nextAway, scrollBackToTop } from "./back-to-top.tsx";
import { EmptyState, ErrorState } from "./states.tsx";
import { SiteFooter, type SiteFooterProps } from "./site-footer.tsx";

const props: SiteFooterProps = {
  name: "Binah Shelf",
  slogan: "Acquiers l’intelligence, un livre à la fois.",
  subline: "Binah : l’intelligence qui discerne.",
  navLabel: "Pied de page",
  colophon: "© 2026 Binah Shelf · Fait au Cameroun",
  columns: [{ title: "Lire", links: [{ href: "/search", label: "Catalogue" }] }],
};

/** `height` px of the target on a 800 px screen; the target is the footer unless `shelf` (its 240 px drawing) or `line` (its last line). */
type Reading = { height: number; shelf?: boolean; line?: boolean };
let report: ((reading: Reading) => void) | undefined;

/** An IntersectionObserver whose readings the test writes. */
function stubObserver() {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: IntersectionObserverCallback) {
        report = ({ height, shelf, line }) =>
          callback(
            [
              {
                target: document.querySelector(
                  shelf ? '[data-slot="colophon-shelf"]' : line ? '[data-slot="colophon-line"]' : '[data-slot="site-footer"]',
                ),
                isIntersecting: height > 0,
                intersectionRect: { height },
                boundingClientRect: { height: shelf ? 240 : 1000 },
                rootBounds: { height: 800 },
              } as unknown as IntersectionObserverEntry,
            ],
            this as unknown as IntersectionObserver,
          );
      }
      observe() {}
      disconnect() {}
    },
  );
}

/** A page scrolled well past its first screens, so the pill is offered. */
function stubAway() {
  vi.stubGlobal("scrollY", 3000);
  vi.stubGlobal("innerHeight", 800);
}

afterEach(() => {
  vi.unstubAllGlobals();
  report = undefined;
  document.documentElement.removeAttribute("data-footer-on");
  document.documentElement.removeAttribute("data-footer-end");
});

describe("SiteFooter", () => {
  it("is one screen tall, with the name, the slogan and the links; the way back up is the floating pill, not the footer", () => {
    render(<SiteFooter {...props} />);
    const footer = screen.getByRole("contentinfo");
    // The screen as it is now (dvh): a phone whose toolbar hides at the page's end gets a taller footer, never more
    // than a screen, never a strip of the page above (owner, 01/01/2027).
    expect(footer).toHaveClass("min-h-dvh");
    expect(footer).not.toHaveClass("min-h-svh");
    expect(footer).not.toHaveClass("min-h-lvh");
    expect(screen.getByText("Binah Shelf")).toHaveClass("font-serif");
    expect(screen.getByRole("navigation", { name: "Pied de page" })).toContainElement(screen.getByRole("link", { name: "Catalogue" }));
    // Lists continue as the reader scrolls: the footer is not where a long page ends, so it
    // has no « Haut de page » of its own, neither a button nor a `#` link.
    expect(screen.queryByRole("link", { name: "Haut de page" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Haut de page" })).toBeNull();
    expect(screen.getByRole("contentinfo").querySelector("button")).toBeNull();
    // The pill rests at the screen's foot over the footer: the last line keeps room for it, under it on a computer
    // (centred pill), beside it on a phone (pill at the right). A phone held upright keeps the tab bar's room under all.
    const line = screen.getByText("© 2026 Binah Shelf · Fait au Cameroun").parentElement!;
    expect(line).toHaveClass("pr-[78px]", "desktop:pb-[calc(84px+env(safe-area-inset-bottom))]");
    expect(footer).toHaveClass("max-desktop:portrait:pb-(--tab-bar)");
    expect(screen.getByText("© 2026 Binah Shelf · Fait au Cameroun")).toBeInTheDocument();
  });

  it("waits at its first frame until it comes into view, then plays once", () => {
    stubObserver();
    render(<SiteFooter {...props} />);
    const footer = screen.getByRole("contentinfo");
    // tokens.css pauses every `[data-colophon]` piece while the footer has no `data-shown`.
    expect(screen.getByText("Binah Shelf").closest("[data-colophon]")).not.toBeNull();
    const shelf = footer.querySelector('[data-slot="colophon-shelf"]')!;
    // Nine standing books and two lying flat, each drawn, and the one that comes out of the row.
    expect(shelf.querySelectorAll("path[pathLength][data-colophon]").length).toBe(12);
    expect(shelf.querySelectorAll("[data-picked]")).toHaveLength(1);
    expect(footer).not.toHaveAttribute("data-shown");
    act(() => report!({ height: 200 }));
    expect(footer).toHaveAttribute("data-shown");
    act(() => report!({ height: 0 }));
    expect(footer).toHaveAttribute("data-shown");
  });

  it("plays its drawing only once the drawing itself is almost wholly on screen", () => {
    stubObserver();
    render(<SiteFooter {...props} />);
    const footer = screen.getByRole("contentinfo");
    act(() => report!({ height: 600 }));
    act(() => report!({ height: 120, shelf: true }));
    // The footer plays, its drawing still waits below the fold.
    expect(footer).toHaveAttribute("data-shown");
    expect(footer).not.toHaveAttribute("data-shelf-shown");
    act(() => report!({ height: 200, shelf: true }));
    expect(footer).toHaveAttribute("data-shelf-shown");
    act(() => report!({ height: 0, shelf: true }));
    expect(footer).toHaveAttribute("data-shelf-shown");
  });

  it("tells the bars to step aside only while it fills most of the screen", () => {
    stubObserver();
    const { unmount } = render(<SiteFooter {...props} />);
    const root = document.documentElement;
    act(() => report!({ height: 300 }));
    expect(root).not.toHaveAttribute("data-footer-on");
    act(() => report!({ height: 600 }));
    expect(root).toHaveAttribute("data-footer-on");
    act(() => report!({ height: 100 }));
    expect(root).not.toHaveAttribute("data-footer-on");
    act(() => report!({ height: 700 }));
    unmount();
    expect(root).not.toHaveAttribute("data-footer-on");
  });

  it("says when its last line is on screen, where the pill may go down (not while its links are at the foot)", () => {
    stubObserver();
    const { unmount } = render(<SiteFooter {...props} />);
    const root = document.documentElement;
    // Most of the screen, but the last line still below: the links may be at the screen's foot.
    act(() => report!({ height: 600 }));
    expect(root).toHaveAttribute("data-footer-on");
    expect(root).not.toHaveAttribute("data-footer-end");
    act(() => report!({ height: 40, line: true }));
    expect(root).toHaveAttribute("data-footer-end");
    act(() => report!({ height: 0, line: true }));
    expect(root).not.toHaveAttribute("data-footer-end");
    act(() => report!({ height: 40, line: true }));
    unmount();
    expect(root).not.toHaveAttribute("data-footer-end");
  });

  it("plays at once where IntersectionObserver does not exist", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<SiteFooter {...props} />);
    expect(screen.getByRole("contentinfo")).toHaveAttribute("data-shown");
    expect(screen.getByRole("contentinfo")).toHaveAttribute("data-shelf-shown");
  });
});

describe("page states", () => {
  it("a state that is the page fills the screen under the bar, and grows its shelf", () => {
    const { container } = render(<EmptyState level={1} label="À venir" title="Les étagères de Yaoundé, bientôt ici." />);
    const section = container.querySelector("section")!;
    expect(section).toHaveAttribute("data-page-state");
    expect(section).toHaveClass("flex", "min-h-[calc(100svh-240px)]", "desktop:min-h-[calc(100svh-214px)]");
    expect(section.querySelector('[aria-hidden="true"]')).toHaveClass("[--shelf:clamp(170px,calc(100svh-560px),460px)]");
  });

  it("a state inside a page keeps its own height", () => {
    const { container } = render(<EmptyState title="Aucun livre" />);
    const section = container.querySelector("section")!;
    expect(section).not.toHaveAttribute("data-page-state");
    expect(section.className).not.toMatch(/min-h-/);
  });

  it("the error page fills the screen too, with a level-one heading", () => {
    const { container } = render(<ErrorState level={1} title="Ça n’a pas marché." retry={{ label: "Réessayer", onClick: () => {} }} />);
    expect(container.querySelector("section")).toHaveAttribute("data-page-state");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ça n’a pas marché.");
  });
});

describe("BackToTop", () => {
  it("is offered past one and a half screens, and only leaves above the first", () => {
    expect(nextAway(false, 1300, 800)).toBe(true);
    expect(nextAway(false, 1000, 800)).toBe(false);
    expect(nextAway(true, 1000, 800)).toBe(true);
    expect(nextAway(true, 700, 800)).toBe(false);
  });

  it("is a glass pill, out of the tab order until the page is far down, hidden only behind a dialog", () => {
    render(<BackToTop label="Haut de page" />);
    const pill = screen.getByRole("button", { name: "Haut de page", hidden: true });
    expect(pill).toHaveClass("glass", "rounded-full", "opacity-0");
    expect(pill).toHaveAttribute("tabindex", "-1");
    const wrapper = pill.parentElement!;
    // Clicks go through the wrapper: only the pill takes them, the footer's links stay usable.
    expect(wrapper).toHaveClass("pointer-events-none");
    expect(wrapper.className).toContain("[body:has([role=dialog][data-state=open])_&]:invisible");
  });

  it("stays over the footer: it is the only way back up", () => {
    stubAway();
    render(
      <>
        <BarsState />
        <BackToTop label="Haut de page" />
      </>,
    );
    document.documentElement.setAttribute("data-footer-on", "");
    const pill = screen.getByRole("button", { name: "Haut de page" });
    expect(pill).toHaveAttribute("data-away");
    expect(pill).toHaveClass("pointer-events-auto", "opacity-100");
    // Nothing hides it there: the one footer rule is the home's, which keeps it off the blocks until the footer.
    expect(pill.className).not.toContain("data-footer-on");
    const footerRules = pill.parentElement!.className.split(" ").filter((name) => name.includes("data-footer-on"));
    expect(footerRules).toEqual(["max-desktop:[html:not([data-footer-on]):has([data-slot=home-hero])_&]:hidden"]);
    // A phone held sideways, whose tab bar steps aside: it goes down into its place only at the footer's last line, by
    // translate (no layout per frame), and stays up while the tab bar is back (focus inside).
    const wrapper = pill.parentElement!;
    expect(wrapper).toHaveClass(
      "transition-[translate]",
      "max-desktop:landscape:[html[data-footer-end]:not(:has([data-slot=tab-bar]:focus-within))_&]:translate-y-(--tab-bar-height)",
    );
    // On a phone the current tab is the way up (`TabBar`): never two.
    expect(wrapper).toHaveClass("max-desktop:[body:has([data-slot=tab-bar]_[data-top])_&]:hidden");
    expect(wrapper.className).not.toMatch(/transition-\[bottom\]|data-footer-on\]_&\]:bottom/);
  });

  it("glides back up and puts the focus on the page's heading", () => {
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    render(
      <main>
        <h1>Chercher un livre</h1>
      </main>,
    );
    scrollBackToTop();
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });

  it("going up leaves the address untouched", () => {
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    stubAway();
    const before = window.location.href;
    render(
      <>
        <main>
          <h1>Chercher un livre</h1>
        </main>
        <BarsState />
        <BackToTop label="Haut de page" />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Haut de page" }));
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    expect(window.location.href).toBe(before);
  });
});
