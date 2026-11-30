import type { SearchItem, SearchResults } from "@binah/openapi-client";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";

const searchListings = vi.fn<(q: string, page: number) => Promise<SearchResults>>();
vi.mock("@/lib/search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/search")>()),
  searchListings: (q: string, page: number) => searchListings(q, page),
}));

const { SearchListings } = await import("@/components/catalog/search-listings");

/** The sentinel's observer: the test says when it comes near the screen. */
let observed: { callback: IntersectionObserverCallback; options?: IntersectionObserverInit } | null = null;
class FakeObserver {
  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    observed = { callback, options };
  }
  observe() {}
  disconnect() {
    observed = null;
  }
}
const sentinelNearScreen = () =>
  act(async () => {
    observed?.callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
  });

const item = (n: number): SearchItem => ({
  listingId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  book: { slug: `livre-${n}`, title: `Livre ${n}`, author: "Auteur" },
  store: { slug: "page-237", name: "Page 237", district: "Bastos" },
  condition: "GOOD",
  photoUrl: null,
  priceXaf: 1000 + n,
});
const page = (number: number, total: number, size = 24): SearchResults => ({
  query: "oyono",
  page: number,
  pageSize: size,
  total,
  books: total,
  shops: 1,
  items: Array.from({ length: Math.min(size, total - (number - 1) * size) }, (_, i) => item((number - 1) * size + i + 1)),
});

function renderGrid(initial: SearchResults) {
  return render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <SearchListings initial={initial} />
    </NextIntlClientProvider>,
  );
}
const cards = () => within(screen.getByRole("list", { name: "Exemplaires trouvés" })).getAllByRole("link");
const footerHeld = () => document.querySelector("[data-footer-held]") !== null;

describe("search results, continued on scroll", () => {
  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    searchListings.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("loads the next page when the sentinel nears the screen, well before the end, and holds the footer meanwhile", async () => {
    searchListings.mockResolvedValueOnce(page(2, 50)).mockResolvedValueOnce(page(3, 50));
    renderGrid(page(1, 50));
    expect(cards()).toHaveLength(24);
    expect(footerHeld()).toBe(true);
    expect(observed?.options?.rootMargin).toBe("0px 0px 1400px 0px");

    await sentinelNearScreen();
    await waitFor(() => expect(cards()).toHaveLength(48));
    expect(searchListings).toHaveBeenLastCalledWith("oyono", 2);
    expect(footerHeld()).toBe(true);
    expect(screen.queryByText(/Vous avez vu/)).not.toBeInTheDocument();

    await sentinelNearScreen();
    await waitFor(() => expect(cards()).toHaveLength(50));
    expect(searchListings).toHaveBeenLastCalledWith("oyono", 3);
    // Exhausted after more than one page: the footer comes back, with the end line above it.
    expect(footerHeld()).toBe(false);
    expect(screen.getByText("Vous avez vu les 50 exemplaires")).toBeInTheDocument();
    // Nothing left: no observer, no further request.
    expect(observed).toBeNull();
    expect(searchListings).toHaveBeenCalledTimes(2);
  });

  it("a failed page keeps the copies shown, stops asking until « Réessayer », and releases the footer", async () => {
    searchListings.mockRejectedValueOnce(new Error("GET /v1/search failed with status 503")).mockResolvedValueOnce(page(2, 30));
    renderGrid(page(1, 30));
    await sentinelNearScreen();
    expect(await screen.findByText("La suite des résultats n’a pas pu se charger.")).toBeInTheDocument();
    expect(cards()).toHaveLength(24);
    expect(footerHeld()).toBe(false);
    // The sentinel is still on screen, but nothing watches it while the error shows.
    expect(observed).toBeNull();
    expect(searchListings).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(cards()).toHaveLength(30));
    expect(searchListings).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Vous avez vu les 30 exemplaires")).toBeInTheDocument();
  });

  it("a list that fits one page has no end line and never holds the footer", () => {
    renderGrid(page(1, 12));
    expect(footerHeld()).toBe(false);
    expect(observed).toBeNull();
    expect(screen.queryByText(/Vous avez vu/)).not.toBeInTheDocument();
  });

  it("a copy that moved to the next page while scrolling is shown once", async () => {
    const second = page(2, 30);
    second.items[0] = item(24); // already on page 1
    searchListings.mockResolvedValueOnce(second);
    renderGrid(page(1, 30));
    await sentinelNearScreen();
    await waitFor(() => expect(searchListings).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(cards()).toHaveLength(29));
  });

  it("each loaded page is announced politely, then the end line", async () => {
    searchListings.mockResolvedValueOnce(page(2, 50)).mockResolvedValueOnce(page(3, 50));
    renderGrid(page(1, 50));
    const live = document.querySelector('[data-slot="search-announcement"]')!;
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live.textContent).toBe("");
    await sentinelNearScreen();
    await waitFor(() => expect(live.textContent).toBe("24 exemplaires de plus"));
    await sentinelNearScreen();
    await waitFor(() => expect(live.textContent).toBe("2 exemplaires de plus. Vous avez vu les 50 exemplaires"));
  });

  it("the end line counts the copies shown, and only when the list was read from page 1", async () => {
    searchListings.mockResolvedValueOnce(page(3, 50));
    renderGrid(page(2, 50));
    await sentinelNearScreen();
    await waitFor(() => expect(cards()).toHaveLength(26));
    expect(screen.queryByText(/Vous avez vu/)).not.toBeInTheDocument();
    expect(footerHeld()).toBe(false);
  });

  it("after a successful « Réessayer », focus moves to the first copy it brought", async () => {
    searchListings.mockRejectedValueOnce(new Error("503")).mockResolvedValueOnce(page(2, 30));
    renderGrid(page(1, 30));
    await sentinelNearScreen();
    const retry = await screen.findByRole("button", { name: "Réessayer" });
    retry.focus();
    fireEvent.click(retry);
    await waitFor(() => expect(cards()).toHaveLength(30));
    await waitFor(() => expect(document.activeElement).toBe(cards()[24]));
  });

  it("without IntersectionObserver, a « Voir la suite » button loads the next page and the footer is not held", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    searchListings.mockResolvedValueOnce(page(2, 30));
    renderGrid(page(1, 30));
    const more = await screen.findByRole("button", { name: "Voir la suite" });
    expect(footerHeld()).toBe(false);
    fireEvent.click(more);
    await waitFor(() => expect(cards()).toHaveLength(30));
    expect(screen.queryByRole("button", { name: "Voir la suite" })).not.toBeInTheDocument();
  });

  it("without JavaScript, the server's HTML pages through the results with plain links", () => {
    const html = renderToString(
      <NextIntlClientProvider locale="fr" messages={messages}>
        <SearchListings initial={page(2, 60)} />
      </NextIntlClientProvider>,
    );
    const noscript = html.slice(html.indexOf("<noscript>"), html.indexOf("</noscript>"));
    expect(noscript).toContain('href="/search?q=oyono&amp;page=1"');
    expect(noscript).toContain('href="/search?q=oyono&amp;page=3"');
  });
});
