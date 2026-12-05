import type { SearchItem, SearchResults } from "@binah/openapi-client";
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
const { readSearchAddress } = await vi.importActual<typeof import("@/lib/search")>("@/lib/search");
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
const cards = () => within(screen.getByRole("list", { name: "Exemplaires trouvés" })).getAllByRole("link");
const footerHeld = () => document.querySelector("[data-footer-held]") !== null;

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
    await waitFor(() => expect(live.textContent).toBe("24 exemplaires de plus, 48 affichés"));
    await sentinelNearScreen();
    await waitFor(() => expect(live.textContent).toBe("2 exemplaires de plus, 50 affichés. Vous avez vu les 50 exemplaires"));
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
    await waitFor(() => expect(heard.at(-1)).toBe("8 exemplaires de plus, 80 affichés. Vous avez vu les 80 exemplaires"));
    observer.disconnect();
    expect([...new Set(heard)]).toEqual([
      "24 exemplaires de plus, 48 affichés",
      "24 exemplaires de plus, 72 affichés",
      "8 exemplaires de plus, 80 affichés. Vous avez vu les 80 exemplaires",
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
    await waitFor(() => expect(live.textContent).toBe("4 exemplaires de plus, 28 affichés. Vous avez vu les 28 exemplaires"));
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
    expect(screen.getByRole("list", { name: "Exemplaires trouvés" })).toHaveAttribute("aria-busy", "true");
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

describe("an ISBN search with other editions (story 04-01, décidé par l'humain le 02/12)", () => {
  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    searchListings.mockReset();
    window.history.replaceState(null, "");
  });
  afterEach(() => vi.unstubAllGlobals());

  const isbnAddress = readSearchAddress({ q: "9782708701231" });
  const other = (n: number): SearchItem => ({ ...item(n), edition: { publisher: "Éditions Africaines", format: "BROCHE", publishedYear: 1954 } });
  const results = (items: SearchItem[], next: string | null = null, number = 1): SearchResults => ({
    ...page(number, items.length, 24),
    query: "9782708701231",
    items,
    next,
  });
  const list = () => screen.getByRole("list", { name: "Exemplaires trouvés" });
  const order = () =>
    [...list().children].map((li) => (li.getAttribute("data-slot") === "other-editions" ? "heading" : li.querySelector("[data-slot=edition-label]") ? "other" : "isbn"));

  it("the ISBN's copies, then « Autres éditions de ce livre », then the other editions' copies, each labelled", () => {
    renderGrid(results([item(1), item(2), other(3)]), isbnAddress);
    expect(order()).toEqual(["isbn", "isbn", "heading", "other"]);
    expect(within(list()).getByRole("heading", { level: 2, name: "Autres éditions de ce livre" })).toBeInTheDocument();
    expect(within(list()).getByText("Éditions Africaines · broché · 1954")).toBeInTheDocument();
    expect(document.querySelector("[data-slot=none-of-this-edition]")).toBeNull();
    // The heading is not a copy: the copies are the links.
    expect(cards()).toHaveLength(3);
  });

  it("the heading comes where the other editions start, even on a later page", async () => {
    searchListings.mockResolvedValueOnce(results([item(3), other(4), other(5)], null, 2));
    renderGrid(results([item(1), item(2)], "after-1"), isbnAddress);
    expect(order()).toEqual(["isbn", "isbn"]);
    await sentinelNearScreen();
    await waitFor(() => expect(order()).toEqual(["isbn", "isbn", "isbn", "heading", "other", "other"]));
  });

  it("no copy of the ISBN's edition: says so, then the other editions", () => {
    renderGrid(results([other(1), other(2)]), isbnAddress);
    expect(order()).toEqual(["heading", "other", "other"]);
    expect(screen.getByText("Aucun exemplaire de cette édition n'est en stock pour l'instant.")).toBeInTheDocument();
  });

  it("a one-edition ISBN, or a title search: no heading, no label", () => {
    renderGrid(results([item(1), item(2)]), isbnAddress);
    expect(document.querySelector("[data-slot=other-editions]")).toBeNull();
    expect(document.querySelector("[data-slot=edition-label]")).toBeNull();
  });
});
