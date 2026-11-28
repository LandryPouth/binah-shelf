import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BackToTop, nextAway, scrollBackToTop } from "./back-to-top.tsx";
import { EmptyState, ErrorState } from "./states.tsx";
import { SiteFooter, type SiteFooterProps } from "./site-footer.tsx";

const props: SiteFooterProps = {
  name: "Binah Shelf",
  slogan: "Acquiers l’intelligence, un livre à la fois.",
  subline: "Binah : l’intelligence qui discerne.",
  navLabel: "Pied de page",
  colophon: "© 2026 Binah Shelf · Fait au Cameroun",
  toTop: { href: "#haut", label: "Haut de page" },
  columns: [{ title: "Lire", links: [{ href: "/search", label: "Catalogue" }] }],
};

type Reading = { height: number };
let report: ((reading: Reading) => void) | undefined;

/** An IntersectionObserver whose readings the test writes: the footer covers `height` px of a 800 px screen. */
function stubObserver() {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: IntersectionObserverCallback) {
        report = ({ height }) =>
          callback(
            [{ intersectionRect: { height }, rootBounds: { height: 800 } } as unknown as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          );
      }
      observe() {}
      disconnect() {}
    },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  report = undefined;
  document.documentElement.removeAttribute("data-footer-on");
});

describe("SiteFooter", () => {
  it("is one screen tall, with the name, the slogan, the links and the way back up", () => {
    render(<SiteFooter {...props} />);
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveClass("min-h-svh");
    expect(screen.getByText("Binah Shelf")).toHaveClass("font-serif");
    expect(screen.getByRole("navigation", { name: "Pied de page" })).toContainElement(screen.getByRole("link", { name: "Catalogue" }));
    expect(screen.getByRole("link", { name: "Haut de page" })).toHaveAttribute("href", "#haut");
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

  it("plays at once where IntersectionObserver does not exist", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(<SiteFooter {...props} />);
    expect(screen.getByRole("contentinfo")).toHaveAttribute("data-shown");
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

  it("is a glass pill, out of the tab order until the page is far down, hidden under the footer", () => {
    render(<BackToTop label="Haut de page" />);
    const pill = screen.getByRole("button", { name: "Haut de page", hidden: true });
    expect(pill).toHaveClass("glass", "rounded-full", "opacity-0");
    expect(pill).toHaveAttribute("tabindex", "-1");
    expect(pill.className).toContain("[html[data-footer-on]_&]:opacity-0");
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
});
