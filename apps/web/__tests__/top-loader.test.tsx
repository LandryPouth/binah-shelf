import type { ShelfCopy } from "@binah/openapi-client";
import { fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";

// The real library here (the setup fakes it everywhere else).
vi.unmock("nextjs-toploader");
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/shelf",
  useSearchParams: () => new URLSearchParams(),
}));

const { TopLoader } = await import("@/components/shell/top-loader");
const { useTopLoader } = await import("nextjs-toploader");
const { ShelfView } = await import("@/components/shelf/shelf-view");
const { ReaderTabBar, ReaderTopNav } = await import("@/components/shell/reader-navigation");
const { SearchDrawerTrigger } = await import("@/components/search/search-drawer-trigger");
const { closeSearchDrawer } = await import("@/lib/search-drawer");

const bar = () => document.querySelector("#nprogress");
/** The loader's own style sheet (sonner's toaster has its own shadows). */
const styles = () => Array.from(document.querySelectorAll("style"), (style) => style.textContent ?? "").find((css) => css.includes("#nprogress")) ?? "";

const copy: ShelfCopy = {
  listingId: "00000000-0000-4000-8000-000000000001",
  book: { slug: "livre-1", title: "Livre 1", author: "Mongo Beti" },
  store: { slug: "page-237", name: "Boutique 1", district: "Bastos" },
  condition: "GOOD",
  photoUrl: null,
  photoIsCover: false,
  priceXaf: 1000,
  inStock: true,
  withdrawn: false, language: "fr",
  priceDropFromXaf: null,
};

// jsdom cannot follow a link: the click is held after the loader's listener has seen it.
const hold = (event: MouseEvent) => event.preventDefault();
beforeEach(() => document.addEventListener("click", hold));
afterEach(async () => {
  document.removeEventListener("click", hold);
  vi.unstubAllGlobals();
  // NProgress is one global bar: finish it and let its fade-out end before the next test.
  useTopLoader().done(true);
  await new Promise((resolve) => setTimeout(resolve, 600));
});

describe("the top loading bar (story 16-02)", () => {
  it("the root layout mounts exactly one, in the accent token, 3 px, without a spinner", () => {
    const layout = readFileSync(path.resolve(__dirname, "../app/[locale]/layout.tsx"), "utf8");
    expect(layout.match(/<TopLoader\b/g)).toHaveLength(1);

    render(<TopLoader />);
    expect(styles()).toContain("#nprogress .bar{background:var(--color-accent);");
    expect(styles()).toContain("height:3px");
    expect(styles()).toContain("z-index:1600");

    render(
      // Any in-app anchor, as `next/link` renders one (an address of this origin).
      <a href={`${window.location.origin}/fr/books/livre-1`} data-testid="link">
        Livre 1
      </a>,
    );
    fireEvent.click(screen.getByTestId("link"));
    expect(bar()).not.toBeNull();
    expect(bar()!.querySelector(".bar")).toHaveAttribute("aria-hidden", "true");
    expect(bar()!.querySelector(".spinner")).toBeNull();
  });

  it("the heart over a shelf card does not light it; the card's own link does", async () => {
    render(
      <NextIntlClientProvider locale="fr" messages={messages}>
        <TopLoader />
        <ShelfView userId="reader-a" firstName="Aïcha" items={[copy]} />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("link", { name: /Livre 1/ }));
    expect(bar()).not.toBeNull();
    useTopLoader().done(true);
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(bar()).toBeNull();

    const heart = screen.getByRole("button", { name: "Retirer « Livre 1 » de mon étagère" });
    // The heart is laid over the card, never inside its link: no anchor for the listener.
    expect(heart.closest("a")).toBeNull();
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    fireEvent.click(heart);
    expect(bar()).toBeNull();
  });

  it("an external link does not light it", () => {
    render(
      <>
        <TopLoader />
        <a href="https://openlibrary.org/" data-testid="out">
          Open Library
        </a>
      </>,
    );
    fireEvent.click(screen.getByTestId("out"));
    expect(bar()).toBeNull();
  });

  it("the phone's search entries open the drawer and never light it (review round 1, P1)", () => {
    render(
      <NextIntlClientProvider locale="fr" messages={messages}>
        <TopLoader />
        <ReaderTopNav />
        <SearchDrawerTrigger label="Chercher un livre">pill</SearchDrawerTrigger>
        <ReaderTabBar />
      </NextIntlClientProvider>,
    );
    const entries = [
      screen.getByRole("link", { name: "Chercher un livre" }),
      screen.getByRole("navigation", { name: messages.nav.mobile }).querySelector<HTMLAnchorElement>('a[aria-haspopup="dialog"]')!,
      screen.getAllByRole("link", { name: "Rechercher" }).find((link) => link.getAttribute("aria-haspopup") === "dialog")!,
    ];
    for (const entry of entries) {
      expect(entry).toBeTruthy();
      fireEvent.click(entry);
      // Nothing navigates, so nothing would ever finish a bar started here.
      expect(useTopLoader().isStarted()).toBe(false);
      expect(bar()).toBeNull();
      closeSearchDrawer();
    }
  });

  it("new tabs, modified clicks, downloads, hash links and the current address never light it (review round 1, P2)", () => {
    const here = window.location.href.split("#")[0];
    render(
      <>
        <TopLoader />
        <a href={`${window.location.origin}/fr/books/livre-1`} target="_blank" rel="noreferrer" data-testid="blank">
          new tab
        </a>
        <a href={`${window.location.origin}/fr/books/livre-1`} data-testid="modified">
          modified
        </a>
        <a href={`${window.location.origin}/fr/liste.csv`} download data-testid="download">
          download
        </a>
        <a href={`${here}#offres`} data-testid="hash">
          hash
        </a>
        <a href={here} data-testid="same">
          same
        </a>
      </>,
    );
    const clicks: [string, MouseEventInit][] = [
      ["blank", {}],
      ["modified", { ctrlKey: true }],
      ["modified", { metaKey: true }],
      ["modified", { shiftKey: true }],
      ["modified", { altKey: true }],
      ["download", {}],
      ["hash", {}],
      ["same", {}],
    ];
    for (const [id, init] of clicks) {
      fireEvent.click(screen.getByTestId(id), init);
      // Not even a flash: a started-then-finished bar would still be in the page, fading.
      expect(bar(), id).toBeNull();
    }
  });

  it("a link with target=\"_self\" lights the bar like any link, not a flash (review round 2, P3)", () => {
    render(
      <>
        <TopLoader />
        <a href={`${window.location.origin}/fr/books/livre-1`} target="_self" data-testid="self">
          self
        </a>
      </>,
    );
    fireEvent.click(screen.getByTestId("self"));
    // Started and left running until the navigation finishes it, as a plain link does.
    expect(useTopLoader().isStarted()).toBe(true);
  });

  it("with reduced motion, the bar has no glow, no crawl and no slide", async () => {
    const matchMedia = window.matchMedia;
    window.matchMedia = ((query: string) =>
      ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList) as typeof window.matchMedia;
    try {
      render(<TopLoader />);
      expect(styles()).toContain("#nprogress .bar{background:var(--color-accent);");
      expect(styles()).not.toContain("box-shadow");
      // No crawl, no slide: started, the bar holds its first width and moves without a transition.
      useTopLoader().start();
      const first = document.querySelector<HTMLElement>("#nprogress .bar")!;
      expect(first.style.transition).toContain("0ms");
      const width = first.style.transform;
      await new Promise((resolve) => setTimeout(resolve, 900));
      expect(document.querySelector<HTMLElement>("#nprogress .bar")!.style.transform).toBe(width);
    } finally {
      window.matchMedia = matchMedia;
    }
  });
});
