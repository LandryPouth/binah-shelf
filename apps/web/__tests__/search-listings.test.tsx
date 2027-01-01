import type { BookCard, SearchResults } from "@binah/openapi-client";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";

type From = number | { after: string };
const searchListings = vi.fn<(q: string, from: From) => Promise<SearchResults>>();
vi.mock("@/lib/search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/search")>()),
  searchListings: (q: string, from: From) => searchListings(q, from),
}));

const { SearchListings } = await import("@/components/catalog/search-listings");
const { InvalidCursorError } = await import("@/lib/search");
const { readSearchAddress, searchAddressHref } = await vi.importActual<typeof import("@/lib/search")>("@/lib/search");
/** The search the grid continues: the words alone (story 06-02 adds the filters to it). */
const address = readSearchAddress({ q: "oyono" });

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

/** One book in stock (story 04-10: one card per book). */
const item = (n: number): BookCard => ({
  slug: `livre-${n}`,
  title: `Livre ${n}`,
  author: "Auteur",
  photoUrl: null,
  photoIsCover: false,
  shopsCount: 1,
  minPriceXaf: 1000 + n,
  matchedAlias: null, titleLanguage: null,
  languages: ["fr"],
});
const page = (number: number, total: number, size = 24): SearchResults => ({
  query: "oyono",
  page: number,
  pageSize: size,
  total,
  shops: 1,
  next: number * size < total ? `after-${number}` : null,
  items: Array.from({ length: Math.min(size, total - (number - 1) * size) }, (_, i) => item((number - 1) * size + i + 1)),
  facets: null,
});

function renderGrid(initial: SearchResults, search = address) {
  return render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <SearchListings initial={initial} address={search} />
    </NextIntlClientProvider>,
  );
}
const cards = () => within(screen.getByRole("list", { name: "Livres trouvés" })).getAllByRole("link");
const footerHeld = () => document.querySelector("[data-footer-held]") !== null;

describe("a card of a book in several languages (story 15-11)", () => {
  const two = { ...page(1, 2), items: [{ ...item(1), shopsCount: 2, languages: ["fr", "en"] }, item(2)] };

  it("names them on its own line, after « Langues : » for a screen reader; one language: no line", () => {
    renderGrid(two);
    const [first, second] = cards();
    const line = first!.querySelector("[data-slot=book-languages]")!;
    expect(line).toHaveTextContent("Langues : Français, anglais");
    expect(line.querySelector(".sr-only")).toHaveTextContent("Langues :");
    expect(second!.querySelector("[data-slot=book-languages]")).toBeNull();
  });

  it("story 15-12: one language that is not the title's is said; the title's own is not", () => {
    renderGrid({ ...page(1, 2), items: [{ ...item(1), titleLanguage: "fr", languages: ["en"] }, { ...item(2), titleLanguage: "fr", languages: ["fr"] }] });
    const [first, second] = cards();
    expect(first!.querySelector("[data-slot=book-languages]")).toHaveTextContent("Langues : Anglais");
    expect(second!.querySelector("[data-slot=book-languages]")).toBeNull();
  });
});

describe("a result opened from a search filtered on a language (story 15-13)", () => {
  it("opens the page on that language; no filter: the book's address alone", () => {
    const { unmount } = renderGrid(page(1, 1), readSearchAddress({ q: "oyono", language: "fr" }));
    expect(cards()[0]).toHaveAttribute("href", "/books/livre-1?language=fr");
    unmount();
    renderGrid(page(1, 1));
    expect(cards()[0]).toHaveAttribute("href", "/books/livre-1");
  });
});

describe("search results, continued on scroll", () => {
  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    searchListings.mockReset();
    // One window for every test: a fresh history entry each time (the list keeps its pages there).
    window.history.replaceState(null, "");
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
    expect(searchListings).toHaveBeenLastCalledWith("oyono", { after: "after-1" });
    expect(footerHeld()).toBe(true);
    expect(screen.queryByText(/Vous avez vu/)).not.toBeInTheDocument();

    await sentinelNearScreen();
    await waitFor(() => expect(cards()).toHaveLength(50));
    expect(searchListings).toHaveBeenLastCalledWith("oyono", { after: "after-2" });
    // Exhausted after more than one page: the footer comes back, with the end line above it.
    expect(footerHeld()).toBe(false);
    expect(screen.getByText("Vous avez vu les 50 livres")).toBeInTheDocument();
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
    expect(screen.getByText("Vous avez vu les 30 livres")).toBeInTheDocument();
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
    await waitFor(() => expect(live.textContent).toBe("24 livres de plus, 48 affichés"));
    await sentinelNearScreen();
    await waitFor(() => expect(live.textContent).toBe("2 livres de plus, 50 affichés. Vous avez vu les 50 livres"));
  });

  it("three full pages in a row: each one is announced with its own words, so none is skipped", async () => {
    searchListings.mockResolvedValueOnce(page(2, 80)).mockResolvedValueOnce(page(3, 80)).mockResolvedValueOnce(page(4, 80));
    renderGrid(page(1, 80));
    const live = document.querySelector('[data-slot="search-announcement"]')!;
    const heard: string[] = [];
    const observer = new MutationObserver(() => heard.push(live.textContent ?? ""));
    observer.observe(live, { childList: true, characterData: true, subtree: true });
    for (const shown of [48, 72, 80]) {
      await sentinelNearScreen();
      await waitFor(() => expect(cards()).toHaveLength(shown));
    }
    await waitFor(() => expect(heard.at(-1)).toBe("8 livres de plus, 80 affichés. Vous avez vu les 80 livres"));
    observer.disconnect();
    expect([...new Set(heard)]).toEqual([
      "24 livres de plus, 48 affichés",
      "24 livres de plus, 72 affichés",
      "8 livres de plus, 80 affichés. Vous avez vu les 80 livres",
    ]);
  });

  it("announces the copies a page really added, not the ones already shown", async () => {
    const second = page(2, 30);
    second.items[0] = item(24);
    second.items[1] = item(23);
    searchListings.mockResolvedValueOnce(second);
    renderGrid(page(1, 30));
    await sentinelNearScreen();
    const live = document.querySelector('[data-slot="search-announcement"]')!;
    await waitFor(() => expect(live.textContent).toBe("4 livres de plus, 28 affichés. Vous avez vu les 28 livres"));
  });

  it("asks for a page once, however often the sentinel fires while it loads", async () => {
    let resolve: (results: SearchResults) => void = () => {};
    searchListings.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    renderGrid(page(1, 30));
    const fire = observed!.callback;
    await act(async () => {
      fire([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
      fire([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
      fire([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    });
    expect(searchListings).toHaveBeenCalledTimes(1);
    // While it loads, the reader sees it, under the grid.
    expect(screen.getByText("Chargement de la suite…")).toBeVisible();
    expect(screen.getByRole("list", { name: "Livres trouvés" })).toHaveAttribute("aria-busy", "true");
    await act(async () => resolve(page(2, 30)));
    await waitFor(() => expect(cards()).toHaveLength(30));
    expect(screen.queryByText("Chargement de la suite…")).not.toBeInTheDocument();
    expect(searchListings).toHaveBeenCalledTimes(1);
  });

  it("« Réessayer » stays in place while it loads, and keeps the focus when it fails again", async () => {
    let reject: (error: Error) => void = () => {};
    searchListings.mockRejectedValueOnce(new Error("503")).mockReturnValueOnce(new Promise((_, r) => (reject = r)));
    renderGrid(page(1, 30));
    await sentinelNearScreen();
    const retry = await screen.findByRole("button", { name: "Réessayer" });
    retry.focus();
    fireEvent.click(retry);
    await waitFor(() => expect(retry).toHaveAttribute("aria-disabled", "true"));
    expect(retry).toHaveTextContent("Chargement de la suite…");
    expect(retry).toBeInTheDocument();
    expect(document.activeElement).toBe(retry);
    // Pressed again while it loads: nothing more is asked.
    fireEvent.click(retry);
    expect(searchListings).toHaveBeenCalledTimes(2);
    await act(async () => reject(new Error("503")));
    await waitFor(() => expect(retry).toHaveTextContent("Réessayer"));
    expect(retry).not.toHaveAttribute("aria-disabled");
    expect(document.activeElement).toBe(retry);
  });

  it("back from a copy: the pages loaded before and the position come back", async () => {
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    window.history.replaceState(null, "");
    searchListings.mockResolvedValueOnce(page(2, 60));
    const first = renderGrid(page(1, 60));
    await sentinelNearScreen();
    await waitFor(() => expect(cards()).toHaveLength(48));
    // The reader scrolls down, then opens a copy (its link is clicked).
    Object.defineProperty(window, "scrollY", { configurable: true, value: 3200 });
    cards()[40]!.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(cards()[40]!);
    first.unmount();

    // « Retour »: the same history entry, the page mounted again from the server's page 1.
    renderGrid(page(1, 60));
    expect(cards()).toHaveLength(48);
    expect(scrollTo).toHaveBeenLastCalledWith(0, 3200);
    expect(searchListings).toHaveBeenCalledTimes(1);
    // It goes on from where it was: the next page after the second.
    searchListings.mockResolvedValueOnce(page(3, 60));
    await sentinelNearScreen();
    await waitFor(() => expect(cards()).toHaveLength(60));
    expect(searchListings).toHaveBeenLastCalledWith("oyono", { after: "after-2" });
    Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
  });

  it("pages saved before one card per book (copies, review P2-1) are ignored: page 1, no crash", () => {
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    const key = `${searchAddressHref(address)}|1`;
    // The per-copy shape a page saved before the deploy holds: no slug, no minPriceXaf.
    const copy = (n: number) => ({
      listingId: `copie-${n}`,
      book: { slug: "une-vie-de-boy", title: "Une vie de boy", author: "Ferdinand Oyono" },
      store: { slug: "page-237", name: "Page 237", district: "Bastos" },
      condition: "GOOD",
      photoUrl: null,
      priceXaf: 2500,
    });
    const oldPage = (number: number) => ({ ...page(number, 60), items: Array.from({ length: 24 }, (_, i) => copy((number - 1) * 24 + i)) });
    const saved = { key, pages: [oldPage(1), oldPage(2)], scrollY: 3200 };
    // Under the old key, and under the new one (written by a build in between): ignored both times.
    for (const state of [{ binahSearch: saved }, { "binahSearch:v2": saved }]) {
      window.history.replaceState(state, "");
      const grid = renderGrid(page(1, 60));
      expect(cards()).toHaveLength(24);
      expect(cards()[0]).toHaveAttribute("href", "/books/livre-1");
      expect(scrollTo).not.toHaveBeenCalled();
      grid.unmount();
    }
  });

  it("a cursor the API refuses (INVALID_CURSOR) reloads page 1 instead of « Réessayer » with it (review P3-1)", async () => {
    searchListings.mockRejectedValueOnce(new InvalidCursorError()).mockResolvedValueOnce(page(1, 60));
    renderGrid(page(1, 60));
    expect(cards()).toHaveLength(24);
    searchListings.mockClear();
    await sentinelNearScreen();
    await waitFor(() => expect(searchListings).toHaveBeenCalledTimes(2));
    expect(searchListings.mock.calls).toEqual([
      ["oyono", { after: "after-1" }],
      ["oyono", 1],
    ]);
    // The list starts over from page 1: no error, no « Réessayer », and it continues from there.
    await waitFor(() => expect(screen.queryByText("Chargement de la suite…")).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Réessayer" })).toBeNull();
    expect(screen.queryByText("La suite des résultats n’a pas pu se charger.")).toBeNull();
    expect(cards()).toHaveLength(24);
    searchListings.mockResolvedValueOnce(page(2, 60));
    await sentinelNearScreen();
    await waitFor(() => expect(cards()).toHaveLength(48));
    expect(searchListings).toHaveBeenLastCalledWith("oyono", { after: "after-1" });
  });

  it("another list in the same history entry starts fresh", async () => {
    window.history.replaceState(null, "");
    searchListings.mockResolvedValueOnce(page(2, 60));
    const first = renderGrid(page(1, 60));
    await sentinelNearScreen();
    await waitFor(() => expect(cards()).toHaveLength(48));
    first.unmount();
    const other = renderGrid({ ...page(1, 60), query: "beyala" }, readSearchAddress({ q: "beyala" }));
    expect(cards()).toHaveLength(24);
    other.unmount();
    // The same words with a filter (story 06-02) are another list too.
    renderGrid(page(1, 60), readSearchAddress({ q: "oyono", condition: "NEW" }));
    expect(cards()).toHaveLength(24);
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
    searchListings.mockResolvedValueOnce(page(2, 60)).mockResolvedValueOnce(page(3, 60));
    renderGrid(page(1, 60));
    const more = await screen.findByRole("button", { name: "Voir la suite" });
    expect(footerHeld()).toBe(false);
    more.focus();
    fireEvent.click(more);
    // In place while it loads, the keyboard on it…
    await waitFor(() => expect(more).toHaveAttribute("aria-disabled", "true"));
    await waitFor(() => expect(document.activeElement).toBe(more));
    // …then on the first copy it brought.
    await waitFor(() => expect(cards()).toHaveLength(48));
    await waitFor(() => expect(document.activeElement).toBe(cards()[24]));
    fireEvent.click(screen.getByRole("button", { name: "Voir la suite" }));
    await waitFor(() => expect(cards()).toHaveLength(60));
    expect(screen.queryByRole("button", { name: "Voir la suite" })).not.toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(cards()[48]));
  });

  it("a page of copies all shown already moves the focus to the last copy, not the page's start", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const second = { ...page(2, 48), items: page(1, 48).items.slice(0, 24) };
    searchListings.mockResolvedValueOnce(second);
    renderGrid(page(1, 48));
    fireEvent.click(await screen.findByRole("button", { name: "Voir la suite" }));
    await waitFor(() => expect(searchListings).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.activeElement).toBe(cards()[23]));
  });

  it("without JavaScript, the server's HTML pages through the results with plain links", () => {
    const html = renderToString(
      <NextIntlClientProvider locale="fr" messages={messages}>
        <SearchListings initial={page(2, 60)} address={address} />
      </NextIntlClientProvider>,
    );
    const noscript = html.slice(html.indexOf("<noscript>"), html.indexOf("</noscript>"));
    expect(noscript).toContain('href="/search?q=oyono&amp;page=3"');
    // The way back is the page's own « ← Résultats précédents », shown with or without JavaScript: not twice.
    expect(noscript).not.toContain("page=1");
  });

  it("no link past the API's last page (SEARCH_RULES.maxPage)", () => {
    const html = renderToString(
      <NextIntlClientProvider locale="fr" messages={messages}>
        <SearchListings initial={{ ...page(1000, 100_000), next: "after-1000" }} address={address} />
      </NextIntlClientProvider>,
    );
    expect(html).not.toContain("page=1001");
  });
});

describe("one card per book (story 04-10, décidé par le propriétaire le 05/12/2026)", () => {
  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    searchListings.mockReset();
    window.history.replaceState(null, "");
  });
  afterEach(() => vi.unstubAllGlobals());

  const results = (items: BookCard[]): SearchResults => ({ ...page(1, items.length, 24), items });

  it("a card links to the book without listing", () => {
    renderGrid(results([{ ...item(1), shopsCount: 3, minPriceXaf: 2500 }]));
    const [card] = cards();
    expect(card).toHaveAttribute("href", "/books/livre-1");
    expect(card!.getAttribute("href")).not.toContain("listing");
  });

  it("several shops read « 3 boutiques · dès 2 500 F », one shop « 1 boutique · 2 500 F », without « dès »", () => {
    renderGrid(results([{ ...item(1), shopsCount: 3, minPriceXaf: 2500 }, { ...item(2), shopsCount: 1, minPriceXaf: 2500 }]));
    const [several, one] = cards();
    const offers = (card: HTMLElement) => card.querySelector("[data-slot=book-offers]")!.textContent!.replace(/\s+/g, " ");
    expect(offers(several!)).toBe("3 boutiques · dès 2 500 F");
    expect(offers(one!)).toBe("1 boutique · 2 500 F");
  });

  it("a book shown on two pages while stock moves is one card", async () => {
    const second = { ...page(2, 26), items: [item(24), item(25)] };
    searchListings.mockResolvedValueOnce(second);
    renderGrid({ ...page(1, 26), next: "after-1" });
    await sentinelNearScreen();
    await waitFor(() => expect(cards()).toHaveLength(25));
  });

  it("an ISBN search shows its one book: no « Autres éditions » heading, no edition label", () => {
    renderGrid({ ...results([{ ...item(1), shopsCount: 4 }]), query: "9782708701231" }, readSearchAddress({ q: "9782708701231" }));
    expect(cards()).toHaveLength(1);
    expect(document.querySelector("[data-slot=other-editions]")).toBeNull();
    expect(document.querySelector("[data-slot=edition-label]")).toBeNull();
  });
});
