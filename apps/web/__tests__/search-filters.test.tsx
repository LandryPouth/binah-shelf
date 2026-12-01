import type { SearchFacets, SearchResults } from "@binah/openapi-client";
import { setViewport } from "@binah/ui/test/viewport";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import type { SearchFilterValues } from "@/lib/search";

const searchListings = vi.fn<(q: string | null, from: number | { after: string }, filters?: SearchFilterValues) => Promise<SearchResults>>();
vi.mock("@/lib/search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/search")>()),
  searchListings: (q: string | null, from: number | { after: string }, _client: unknown, options?: { filters?: SearchFilterValues }) =>
    searchListings(q, from, options?.filters),
}));
vi.mock("@/lib/api", () => ({ visitorApi: async () => ({}) }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: React.ReactNode }) => children }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

const { readSearchAddress, searchAddressHref, activeFilterCount, withoutFilters } = await vi.importActual<typeof import("@/lib/search")>("@/lib/search");
const { default: SearchPage } = await import("@/app/(reader)/search/page");

const facets: SearchFacets = {
  rayons: [
    { value: "ROMANS", count: 30 },
    { value: "SCOLAIRE", count: 8 },
    { value: "JEUNESSE", count: 0 },
    { value: "BUSINESS", count: 0 },
    { value: "BD_MANGAS", count: 0 },
    { value: "RELIGION", count: 0 },
    { value: "ESSAIS", count: 1 },
  ],
  conditions: [
    { value: "NEW", count: 14 },
    { value: "LIKE_NEW", count: 6 },
    { value: "VERY_GOOD", count: 9 },
    { value: "GOOD", count: 11 },
    { value: "ACCEPTABLE", count: 0 },
  ],
  languages: [{ value: "fr", count: 38 }],
  cities: [
    { value: "YAOUNDE", count: 30 },
    { value: "DOUALA", count: 8 },
  ],
  stores: [{ slug: "page-237", name: "Page 237", count: 12 }],
  price: { min: 1000, max: 6500 },
};

const item = (n: number, condition: "NEW" | "GOOD" = "NEW") => ({
  listingId: `00000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`,
  book: { slug: `livre-${n}`, title: `Livre ${n}`, author: "Ferdinand Oyono" },
  store: { slug: "page-237", name: "Page 237", district: "Bastos" },
  condition,
  photoUrl: null,
  priceXaf: 3000,
});

const results = (over: Partial<SearchResults> = {}): SearchResults => ({
  query: "oyono",
  page: 1,
  pageSize: 24,
  total: 14,
  books: 5,
  shops: 3,
  next: null,
  items: [item(1), item(2)],
  facets,
  ...over,
});

async function renderPage(params: Record<string, string | string[]>) {
  const element = await SearchPage({ searchParams: Promise.resolve(params) });
  return render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      {element}
    </NextIntlClientProvider>,
  );
}

describe("the search's address", () => {
  it("filters from and to the address", () => {
    const address = readSearchAddress({
      q: " oyono ",
      condition: ["GOOD", "VERY_GOOD", "MINT"],
      priceMax: "3000",
      city: "YAOUNDE",
      sort: "price-asc",
      rayon: "POESIE",
    });
    expect(address).toEqual({
      q: "oyono",
      rayon: null,
      // In the brief's order, an unknown one dropped (the API would refuse it).
      conditions: ["VERY_GOOD", "GOOD"],
      priceMin: null,
      priceMax: 3000,
      language: null,
      city: "YAOUNDE",
      store: null,
      sort: "price-asc",
    });
    const href = searchAddressHref(address);
    expect(href).toBe("/search?q=oyono&condition=VERY_GOOD&condition=GOOD&priceMax=3000&city=YAOUNDE&sort=price-asc");
    // Both ways: the address read back is the same search.
    expect(readSearchAddress(Object.fromEntries(groupParams(new URL(href, "http://x").searchParams)))).toEqual(address);
    expect(activeFilterCount(address)).toBe(4);
    expect(searchAddressHref(withoutFilters(address))).toBe("/search?q=oyono&sort=price-asc");

    // A typed price, an inverted range, a bad language or shop slug: dropped, never sent.
    expect(readSearchAddress({ q: "x", priceMin: "5000", priceMax: "1000", language: "fra", store: "x' OR 1=1" })).toMatchObject({
      priceMin: null,
      priceMax: null,
      language: null,
      store: null,
    });
    expect(readSearchAddress({ q: "x", priceMin: "trois mille" }).priceMin).toBeNull();
    // A rayon alone is a search; relevance is never written.
    expect(searchAddressHref({ ...readSearchAddress({}), rayon: "SCOLAIRE" })).toBe("/search?rayon=SCOLAIRE");
  });
});

function groupParams(params: URLSearchParams): Array<[string, string | string[]]> {
  return [...new Set(params.keys())].map((key) => {
    const values = params.getAll(key);
    return [key, values.length > 1 ? values : values[0]!];
  });
}

describe("/search with filters", () => {
  beforeEach(() => {
    searchListings.mockReset();
    push.mockClear();
    setViewport(1440);
  });

  it("reloaded with a condition: the column shows « Neuf » checked with its count, and the results are the filtered ones", async () => {
    searchListings.mockResolvedValue(results());
    await renderPage({ q: "oyono", condition: "NEW" });

    expect(searchListings).toHaveBeenCalledWith("oyono", 1, expect.objectContaining({ conditions: ["NEW"] }));
    // Every family open in the column, in the brief's order, no dropdown to open first.
    const column = screen.getByRole("complementary", { name: "Filtres" });
    expect(within(column).getAllByRole("group").map((group) => group.querySelector("legend")?.textContent)).toEqual([
      "État",
      "Prix",
      "Langue",
      "Ville",
      "Boutique",
    ]);
    const neuf = within(column).getByRole("checkbox", { name: /Neuf/ });
    expect(neuf).toHaveAttribute("aria-checked", "true");
    expect(neuf).toHaveTextContent("14");
    // A condition that would leave nothing is shown, disabled, with its 0.
    const acceptable = within(column).getByRole("checkbox", { name: /Acceptable/ });
    expect(acceptable).toBeDisabled();
    expect(acceptable).toHaveTextContent("· défauts décrits");
    expect(acceptable).toHaveTextContent("0");
    // The rayons, « Tout » first and current.
    const rayons = screen.getByRole("navigation", { name: "Rayons" });
    expect(within(rayons).getByRole("link", { name: "Tout" })).toHaveAttribute("aria-current", "page");
    expect(within(rayons).getByRole("link", { name: /^Scolaire, 8 exemplaires/ })).toHaveAttribute(
      "href",
      "/search?q=oyono&rayon=SCOLAIRE&condition=NEW",
    );
    expect(within(rayons).getByText("Jeunesse").closest("[aria-disabled]")).not.toBeNull();
    // Ticking another condition applies it at once: a new address, the results scrolled nowhere.
    await userEvent.click(within(column).getByRole("checkbox", { name: /Bon état/ }));
    expect(push).toHaveBeenLastCalledWith("/search?q=oyono&condition=NEW&condition=GOOD", { scroll: false });
    // « Effacer » on a set family clears it alone; an unset family has none.
    expect(within(column).queryByRole("button", { name: "Effacer le filtre Ville" })).toBeNull();
    await userEvent.click(within(column).getByRole("button", { name: "Effacer le filtre État" }));
    expect(push).toHaveBeenLastCalledWith("/search?q=oyono", { scroll: false });
    // « Tout effacer », at the column's head while a filter is set, keeps the words alone.
    await userEvent.click(within(column).getByRole("button", { name: "Tout effacer" }));
    expect(push).toHaveBeenLastCalledWith("/search?q=oyono", { scroll: false });
  });

  it("above the results: the count, the order, and the filters in force, each removed by its ✕", async () => {
    searchListings.mockResolvedValue(results());
    await renderPage({ q: "oyono", condition: ["NEW", "GOOD"], priceMax: "5000", store: "page-237" });

    const chips = screen.getByRole("list", { name: "Filtres actifs" });
    expect(within(chips).getAllByRole("button").map((chip) => chip.textContent)).toEqual(["Neuf", "Bon état", "Jusqu’à 5\u202f000 F", "Page 237"]);
    await userEvent.click(within(chips).getByRole("button", { name: "Retirer le filtre Bon état" }));
    expect(push).toHaveBeenLastCalledWith("/search?q=oyono&condition=NEW&priceMax=5000&store=page-237", { scroll: false });
    await userEvent.click(within(chips).getByRole("button", { name: "Retirer le filtre Jusqu’à 5\u202f000 F" }));
    expect(push).toHaveBeenLastCalledWith("/search?q=oyono&condition=NEW&condition=GOOD&store=page-237", { scroll: false });

    // The order: a floating list, applied at once, the filters kept.
    await userEvent.click(screen.getByRole("button", { name: "Trier : pertinence" }));
    await userEvent.click(await screen.findByRole("radio", { name: "prix croissant" }));
    expect(push).toHaveBeenLastCalledWith("/search?q=oyono&condition=NEW&condition=GOOD&priceMax=5000&store=page-237&sort=price-asc", {
      scroll: false,
    });

    // Nothing set, no chips.
    searchListings.mockResolvedValue(results());
    const { container } = await renderPage({ q: "dumas" });
    expect(within(container).queryByRole("list", { name: "Filtres actifs" })).toBeNull();
  });

  it("the column's price: a typed minimum applies on Enter, the range's edge is no bound", async () => {
    searchListings.mockResolvedValue(results());
    await renderPage({ q: "oyono" });
    const column = screen.getByRole("complementary", { name: "Filtres" });
    const price = within(column).getByRole("group", { name: "Prix" });
    expect(within(price).getAllByRole("slider")).toHaveLength(2);
    const min = within(price).getByRole("textbox", { name: /Prix minimum/ });
    expect(min).toHaveValue("1000");
    await userEvent.clear(min);
    await userEvent.type(min, "2500{Enter}");
    expect(push).toHaveBeenLastCalledWith("/search?q=oyono&priceMin=2500", { scroll: false });
    // A maximum typed under the minimum: the two are swapped, never refused.
    push.mockClear();
    const max = within(price).getByRole("textbox", { name: /Prix maximum/ });
    await userEvent.clear(max);
    await userEvent.type(max, "1500{Enter}");
    expect(push).toHaveBeenLastCalledWith("/search?q=oyono&priceMin=1500&priceMax=2500", { scroll: false });
  });

  it("a long list shows five shops, « Voir plus » the rest in place", async () => {
    const stores = Array.from({ length: 7 }, (_, n) => ({ slug: `boutique-${n + 1}`, name: `Boutique ${n + 1}`, count: 7 - n }));
    searchListings.mockResolvedValue(results({ facets: { ...facets, stores } }));
    await renderPage({ q: "oyono", store: "boutique-7" });
    const shops = within(screen.getByRole("complementary", { name: "Filtres" })).getByRole("group", { name: "Boutique" });
    // The five first, and the chosen one, always shown.
    expect(within(shops).getAllByRole("radio").map((shop) => shop.dataset.value)).toEqual([
      "boutique-1",
      "boutique-2",
      "boutique-3",
      "boutique-4",
      "boutique-5",
      "boutique-7",
    ]);
    const more = within(shops).getByRole("button", { name: "Voir plus (2)" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(more);
    expect(within(shops).getAllByRole("radio")).toHaveLength(7);
    expect(within(shops).getByRole("button", { name: "Voir moins" })).toHaveAttribute("aria-expanded", "true");
    // One shop at a time: another replaces it, the chosen one again clears it.
    await userEvent.click(within(shops).getByRole("radio", { name: /Boutique 6/ }));
    expect(push).toHaveBeenLastCalledWith("/search?q=oyono&store=boutique-6", { scroll: false });
    await userEvent.click(within(shops).getByRole("radio", { name: /Boutique 7/ }));
    expect(push).toHaveBeenLastCalledWith("/search?q=oyono", { scroll: false });
  });

  it("drawer shows the count before applying", async () => {
    setViewport(390);
    searchListings.mockResolvedValue(results({ total: 38 }));
    await renderPage({ q: "oyono", priceMax: "6000" });

    const open = screen.getByRole("button", { name: "Filtres, 1 actif" });
    await userEvent.click(open);
    const drawer = await screen.findByRole("dialog", { name: "Filtres" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "drawer");
    expect(within(drawer).getByRole("button", { name: "Voir 38 exemplaires" })).toBeInTheDocument();

    searchListings.mockResolvedValue(results({ total: 20 }));
    await userEvent.click(within(drawer).getByRole("checkbox", { name: /^Neuf/ }));
    await userEvent.click(within(drawer).getByRole("checkbox", { name: /^Comme neuf/ }));
    // The count of the staged filters, asked once the ticking pauses, before anything is applied.
    await waitFor(() => expect(within(drawer).getByRole("button", { name: "Voir 20 exemplaires" })).toBeInTheDocument());
    expect(searchListings).toHaveBeenLastCalledWith("oyono", 1, expect.objectContaining({ conditions: ["NEW", "LIKE_NEW"], priceMax: 6000 }));
    expect(push).not.toHaveBeenCalled();

    await userEvent.click(within(drawer).getByRole("button", { name: "Voir 20 exemplaires" }));
    expect(push).toHaveBeenCalledWith("/search?q=oyono&condition=NEW&condition=LIKE_NEW&priceMax=6000");
  });

  it("« Filtres » shows the number of active filters", async () => {
    setViewport(390);
    searchListings.mockResolvedValue(results());
    await renderPage({ q: "oyono", condition: ["NEW", "LIKE_NEW"], city: "DOUALA" });
    const open = screen.getByRole("button", { name: "Filtres, 3 actifs" });
    expect(within(open).getByText("3")).toBeInTheDocument();
  });

  it("clear the filters from the empty state", async () => {
    searchListings.mockResolvedValue(results({ total: 0, books: 0, shops: 0, items: [] }));
    await renderPage({ q: "oyono", condition: "ACCEPTABLE", city: "DOUALA" });

    expect(screen.getByRole("heading", { name: "Aucun exemplaire ne correspond à ces filtres." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", "/search?q=oyono");
    // As tall as a page, even empty; the filters stay, to loosen one instead.
    const empty = document.querySelector("[data-slot=search-filtered-empty]")!;
    expect(empty.className).toMatch(/flex-1/);
    expect(empty.closest("section")?.className).toMatch(/min-h-\[calc\(100svh/);
    expect(screen.getByRole("complementary", { name: "Filtres" })).toBeInTheDocument();
  });

  describe("only the books scroll", () => {
    type Watch = { callback: IntersectionObserverCallback; target: Element | null; init?: IntersectionObserverInit; live: boolean };
    let watches: Watch[] = [];
    beforeEach(() => {
      watches = [];
      vi.stubGlobal(
        "IntersectionObserver",
        class {
          watch: Watch;
          constructor(callback: IntersectionObserverCallback, init?: IntersectionObserverInit) {
            this.watch = { callback, init, target: null, live: true };
            watches.push(this.watch);
          }
          observe(target: Element) {
            this.watch.target = target;
          }
          disconnect() {
            this.watch.live = false;
          }
        },
      );
      return () => vi.unstubAllGlobals();
    });
    /** The observer of the sentinel in use (a width change replaces it). */
    const lastWatch = () => [...watches].reverse().find((watch) => watch.live)!;
    const sentinelPasses = async (gone: boolean, top: number) => {
      const watch = lastWatch();
      await act(async () =>
        watch.callback([{ isIntersecting: !gone, boundingClientRect: { top } } as IntersectionObserverEntry], {} as IntersectionObserver),
      );
    };

    it("a computer: the column scrolls on its own, the head holds under the nav and turns to glass once stuck", async () => {
      searchListings.mockResolvedValue(results());
      await renderPage({ q: "oyono", condition: "NEW" });

      // The column: held under the 70 px nav, a screen tall, its families in their own scroll that never chains to the page.
      const column = screen.getByRole("complementary", { name: "Filtres" });
      expect(column.className).toMatch(/\bsticky\b/);
      expect(column.className).toMatch(/top-\[70px\]/);
      expect(column.className).toMatch(/h-\[calc\(100svh-70px\)\]/);
      expect(column.className).toMatch(/overflow-hidden/);
      const scroll = column.querySelector("[data-slot=search-filter-scroll]")!;
      expect(scroll.className).toMatch(/overflow-y-auto/);
      expect(scroll.className).toMatch(/overscroll-contain/);
      expect(within(scroll as HTMLElement).getByRole("group", { name: "État" })).toBeInTheDocument();
      // « Tout effacer » stays at the column's head, out of the scroll.
      expect(scroll.contains(within(column).getByRole("button", { name: "Tout effacer" }))).toBe(false);

      // The head: the sticky element, holding the title, the rayons, the order and the filters in force; the books are outside it.
      const head = document.querySelector<HTMLElement>("[data-slot=search-results-head]")!;
      expect(head.className).toMatch(/desktop:sticky/);
      expect(head.className).toMatch(/desktop:top-\[70px\]/);
      expect(within(head).getByRole("heading", { level: 1 })).toBeInTheDocument();
      expect(within(head).getByRole("navigation", { name: "Rayons" })).toBeInTheDocument();
      expect(within(head).getByRole("button", { name: "Trier : pertinence" })).toBeInTheDocument();
      expect(within(head).getByRole("list", { name: "Filtres actifs" })).toBeInTheDocument();
      expect(within(head).queryByRole("link", { name: /Livre 1/ })).toBeNull();

      // At rest it lies flat; once its sentinel has gone under the nav it floats, in glass.
      const watch = lastWatch();
      expect(watch.target).toHaveAttribute("data-slot", "search-results-head-sentinel");
      expect(watch.init?.rootMargin).toBe("-70px 0px 0px 0px");
      expect(head).not.toHaveAttribute("data-stuck");
      expect(head.className).not.toMatch(/glass-bar/);
      await sentinelPasses(true, 40);
      expect(head).toHaveAttribute("data-stuck");
      expect(head.className).toMatch(/desktop:glass-bar/);
      await sentinelPasses(false, 120);
      expect(head).not.toHaveAttribute("data-stuck");
      // Out of view below the fold is not stuck either.
      await sentinelPasses(true, 2000);
      expect(head).not.toHaveAttribute("data-stuck");
    });

    it("a phone: the counts hold under the 60 px nav, in glass once stuck", async () => {
      setViewport(390);
      searchListings.mockResolvedValue(results());
      await renderPage({ q: "oyono" });
      const bar = document.querySelector<HTMLElement>("[data-slot=search-results-head-bar]")!;
      expect(bar.className).toMatch(/(^|\s)sticky(\s|$)/);
      expect(bar.className).toMatch(/(^|\s)top-15(\s|$)/);
      expect(bar).toHaveTextContent("14 exemplaires · 3 boutiques");
      // The title stays out of what holds: it would take too much of a small screen.
      expect(within(bar).queryByRole("heading")).toBeNull();
      const watch = lastWatch();
      expect(watch.init?.rootMargin).toBe("-60px 0px 0px 0px");
      await sentinelPasses(true, 30);
      expect(bar).toHaveAttribute("data-stuck");
      expect(bar.className).toMatch(/(^|\s)glass-bar(\s|$)/);
    });
  });

  it("a rayon alone is a search; nothing at all is the search's start", async () => {
    searchListings.mockResolvedValue(results({ query: null }));
    await renderPage({ rayon: "SCOLAIRE" });
    expect(searchListings).toHaveBeenCalledWith(null, 1, expect.objectContaining({ rayon: "SCOLAIRE" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Scolaire");

    searchListings.mockClear();
    await renderPage({ sort: "price-asc" });
    expect(searchListings).not.toHaveBeenCalled();
  });
});
