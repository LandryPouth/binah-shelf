import type { SearchFacets, SearchResults } from "@binah/openapi-client";
import { SEARCH_FILTERS } from "@binah/shared";
import { setViewport } from "@binah/ui/test/viewport";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import type { SearchFilterValues } from "@/lib/search";

const askedLang = vi.fn<(lang: string | undefined) => void>();
const searchListings = vi.fn<(q: string | null, from: number | { after: string }, filters?: SearchFilterValues) => Promise<SearchResults>>();
vi.mock("@/lib/search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/search")>()),
  searchListings: (q: string | null, from: number | { after: string }, _client: unknown, options?: { filters?: SearchFilterValues; lang?: string }) => {
    askedLang(options?.lang);
    return searchListings(q, from, options?.filters);
  },
}));
vi.mock("@/lib/api", () => ({ visitorApi: async () => ({}) }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: React.ReactNode }) => children }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

const { readSearchAddress, searchAddressHref, activeFilterCount, withoutFilters } = await vi.importActual<typeof import("@/lib/search")>("@/lib/search");
const { default: SearchPage } = await import("@/app/[locale]/(reader)/search/page");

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
    { value: "DOUALA", count: 8 },
    { value: "YAOUNDE", count: 30 },
    { value: "KRIBI", count: 0 },
    { value: "LIMBE", count: 0 },
    { value: "BUEA", count: 0 },
    { value: "BAFANG", count: 0 },
    { value: "BAFOUSSAM", count: 0 },
  ],
  stores: [{ slug: "page-237", name: "Page 237", count: 12 }],
  storesTotal: 1,
  price: { min: 1000, max: 6500 },
};

/** One book in stock (story 04-10: the results are one card per book). */
const item = (n: number) => ({
  slug: `livre-${n}`,
  title: `Livre ${n}`,
  author: "Ferdinand Oyono",
  photoUrl: null,
  photoIsCover: false,
  shopsCount: 1,
  minPriceXaf: 3000,
  matchedAlias: null, titleLanguage: null,
  languages: ["fr"],
});

const results = (over: Partial<SearchResults> = {}): SearchResults => ({
  query: "oyono",
  page: 1,
  pageSize: 24,
  total: 14,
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
    // Frameless rows: a 0 is not written, the hint is the row's tooltip in the column (story 01-06:
    // a shadcn Tooltip, was a title), shown even on a disabled row.
    const acceptable = within(column).getByRole("checkbox", { name: /Acceptable/ });
    expect(acceptable).toBeDisabled();
    fireEvent.pointerMove(acceptable.closest("[data-slot=filter-hint]")!, { pointerType: "mouse" });
    // The hint is also the row's accessible description, there while the tooltip is closed (review P2-2).
    expect(acceptable).toHaveAccessibleDescription("· défauts décrits");
    // The tooltip waits a beat (700 ms, review P3-9) before it shows.
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(await screen.findByRole("tooltip", {}, { timeout: 2000 })).toHaveTextContent("Acceptable · défauts décrits");
    expect(acceptable).not.toHaveTextContent("0");
    expect(acceptable.className).toMatch(/disabled:text-line-strong/);
    expect(neuf.className).toMatch(/text-accent-strong/);
    expect(neuf.className).not.toMatch(/hover:bg-mist|rounded-field/);
    // The rayons, « Tout » first and current.
    const rayons = screen.getByRole("navigation", { name: "Rayons" });
    expect(within(rayons).getByRole("link", { name: "Tout" })).toHaveAttribute("aria-current", "page");
    expect(within(rayons).getByRole("link", { name: /^Scolaire, 8 livres/ })).toHaveAttribute(
      "href",
      "/search?q=oyono&rayon=SCOLAIRE&condition=NEW",
    );
    // An empty rayon: no link, plain text read with its 0, in the text itself (an `aria-label` on
    // a role-less span is dropped by screen readers; review 06-02 round 2).
    expect(within(rayons).queryByRole("link", { name: /Jeunesse/ })).toBeNull();
    const empty = within(rayons).getByText("Jeunesse");
    expect(empty).toHaveTextContent("Jeunesse, aucun livre");
    expect(empty.querySelector(".sr-only")).toHaveTextContent(", aucun livre");
    expect(empty).not.toHaveAttribute("aria-label");
    expect(empty).not.toHaveAttribute("aria-disabled");
    // « Tout », the rayons with copies, then the empty ones, last.
    expect([...rayons.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
      "Tout",
      "Romans30",
      "Scolaire8",
      "Essais1",
      "Jeunesse, aucun livre",
      "Business, aucun livre",
      "BD & mangas, aucun livre",
      "Religion, aucun livre",
    ]);
    // Ticking another condition applies it at once: a new address, the results scrolled nowhere.
    await userEvent.click(within(column).getByRole("checkbox", { name: /Bon état/ }));
    expect(push).toHaveBeenLastCalledWith("/search?q=oyono&condition=NEW&condition=GOOD", { scroll: false });
    // « Effacer » on a set family clears it alone; an unset family has none.
    expect(within(column).queryByRole("button", { name: "Effacer le filtre Ville" })).toBeNull();
    await userEvent.click(within(column).getByRole("button", { name: "Effacer le filtre État" }));
    expect(push).toHaveBeenLastCalledWith("/search?q=oyono", { scroll: false });
    // « Tout effacer », at the band's filters head while a filter is set, keeps the words alone.
    const railHead = document.querySelector<HTMLElement>("[data-slot=search-rail-head]")!;
    expect(within(railHead).getByRole("heading", { name: "Filtres1" })).toBeInTheDocument();
    await userEvent.click(within(railHead).getByRole("button", { name: "Tout effacer" }));
    expect(push).toHaveBeenLastCalledWith("/search?q=oyono", { scroll: false });
  });

  it("in the band: the count, the order, and the filters in force, each removed by its ✕", async () => {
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

    // Nothing set, no words and no « Tout effacer ».
    searchListings.mockResolvedValue(results());
    const { container } = await renderPage({ q: "dumas" });
    expect(within(container).queryByRole("list", { name: "Filtres actifs" })).toBeNull();
    expect(within(container.querySelector<HTMLElement>("[data-slot=search-rail-head]")!).queryByRole("button", { name: "Tout effacer" })).toBeNull();
  });

  it("the column's price: a typed minimum applies on Enter, the range's edge is no bound", async () => {
    searchListings.mockResolvedValue(results());
    await renderPage({ q: "oyono" });
    const column = screen.getByRole("complementary", { name: "Filtres" });
    const price = within(column).getByRole("group", { name: "Prix" });
    expect(within(price).getAllByRole("slider")).toHaveLength(2);
    const min = within(price).getByRole("textbox", { name: /Prix minimum/ });
    // Written as a price is, read back digits only.
    expect(min).toHaveValue("1\u202f000");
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

  it("the seven launch cities, in their order: five, « Voir plus » the last two; a city past the five, chosen, stays shown", async () => {
    searchListings.mockResolvedValue(results());
    await renderPage({ q: "oyono" });
    const cities = within(screen.getByRole("complementary", { name: "Filtres" })).getByRole("group", { name: "Ville" });
    expect(within(cities).getAllByRole("radio").map((city) => city.textContent?.replace(/\d+$/, ""))).toEqual([
      "Douala",
      "Yaoundé",
      "Kribi",
      "Limbe",
      "Buea",
    ]);
    await userEvent.click(within(cities).getByRole("button", { name: "Voir plus (2)" }));
    expect(within(cities).getAllByRole("radio").map((city) => city.dataset.value)).toEqual(SEARCH_FILTERS.cities);
    cleanup();

    searchListings.mockResolvedValue(results({ facets: { ...facets, cities: facets.cities.map((c) => ({ ...c, count: c.value === "BAFOUSSAM" ? 2 : 0 })) } }));
    await renderPage({ q: "oyono", city: "BAFOUSSAM" });
    expect(searchListings).toHaveBeenLastCalledWith("oyono", 1, expect.objectContaining({ city: "BAFOUSSAM" }));
    const chosen = within(screen.getByRole("complementary", { name: "Filtres" })).getByRole("group", { name: "Ville" });
    expect(within(chosen).getByRole("radio", { name: /Bafoussam/ })).toHaveAttribute("aria-checked", "true");
  });

  it("one choice is a radio group: one tab stop, the arrows move, Space chooses (review 06-02 round 2)", async () => {
    const stores = Array.from({ length: 3 }, (_, n) => ({ slug: `boutique-${n + 1}`, name: `Boutique ${n + 1}`, count: 3 - n }));
    searchListings.mockResolvedValue(results({ facets: { ...facets, stores } }));
    await renderPage({ q: "oyono", store: "boutique-2" });
    const column = screen.getByRole("complementary", { name: "Filtres" });
    const group = within(column).getByRole("radiogroup", { name: "Boutique" });
    const [first, second, third] = within(group).getAllByRole("radio");
    // The chosen one is the group's only tab stop.
    expect([first, second, third].map((radio) => radio!.tabIndex)).toEqual([-1, 0, -1]);
    second!.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(third).toHaveFocus();
    // The tab stop moves with the focus: Tab leaves the group from where the arrows left it
    // (review 06-02 round 3).
    expect([first, second, third].map((radio) => radio!.tabIndex)).toEqual([-1, -1, 0]);
    await userEvent.keyboard("{ArrowDown}");
    expect(first).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    expect(third).toHaveFocus();
    await userEvent.keyboard("{Home}");
    expect(first).toHaveFocus();
    // Moving applies nothing: a choice is a new search, made by Space or Enter.
    expect(push).not.toHaveBeenCalled();
    await userEvent.keyboard(" ");
    expect(push).toHaveBeenLastCalledWith("/search?q=oyono&store=boutique-1", { scroll: false });
    // Several choices stay checkboxes, each its own stop, with no radio group.
    const conditions = within(column).getByRole("group", { name: "État" });
    expect(within(conditions).queryByRole("radiogroup")).toBeNull();
    expect(within(conditions).getAllByRole("checkbox").every((box) => box.tabIndex === 0)).toBe(true);
  });

  it("drawer shows the count before applying", async () => {
    setViewport(390);
    searchListings.mockResolvedValue(results({ total: 38 }));
    await renderPage({ q: "oyono", priceMax: "6000" });

    const open = screen.getByRole("button", { name: "Filtres de « oyono », 1 actif : Jusqu’à 6\u202f000 F. Tri : pertinence" });
    await userEvent.click(open);
    const drawer = await screen.findByRole("dialog", { name: "Filtres" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "drawer");
    expect(within(drawer).getByRole("button", { name: "Voir 38 livres" })).toBeInTheDocument();

    searchListings.mockResolvedValue(results({ total: 20 }));
    await userEvent.click(within(drawer).getByRole("checkbox", { name: /^Neuf/ }));
    await userEvent.click(within(drawer).getByRole("checkbox", { name: /^Comme neuf/ }));
    // The count of the staged filters, asked once the ticking pauses, before anything is applied.
    await waitFor(() => expect(within(drawer).getByRole("button", { name: "Voir 20 livres" })).toBeInTheDocument());
    // Read once settled, from a status region: the button itself is no live region, so no
    // « Calcul… » is read at each tick (review 06-02 round 2).
    expect(within(drawer).getByRole("status")).toHaveTextContent("20 livres avec ces filtres");
    expect(drawer.querySelector("[aria-live]:not([role=status])")).toBeNull();
    expect(searchListings).toHaveBeenLastCalledWith("oyono", 1, expect.objectContaining({ conditions: ["NEW", "LIKE_NEW"], priceMax: 6000 }));
    // Asked in the page's language, as the results are (story 15-03, review round 4): the same count.
    expect(askedLang).toHaveBeenLastCalledWith("fr");
    expect(push).not.toHaveBeenCalled();

    await userEvent.click(within(drawer).getByRole("button", { name: "Voir 20 livres" }));
    expect(push).toHaveBeenCalledWith("/search?q=oyono&condition=NEW&condition=LIKE_NEW&priceMax=6000");
  });

  it("a filter-only search with everything unticked asks nothing the API would refuse (review 06-02, P3-8)", async () => {
    setViewport(390);
    searchListings.mockResolvedValue(results({ query: null, total: 14 }));
    await renderPage({ condition: "NEW" });
    searchListings.mockClear();
    await userEvent.click(screen.getByRole("button", { name: /^Filtres, 1 actif/ }));
    const drawer = await screen.findByRole("dialog", { name: "Filtres" });
    await userEvent.click(within(drawer).getByRole("checkbox", { name: /^Neuf/ }));
    // No words and no filter staged: no request (it would be INVALID_QUERY), no failure shown.
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(searchListings).not.toHaveBeenCalled();
    expect(within(drawer).getByRole("button", { name: "Voir les livres" })).toBeInTheDocument();
  });

  it("the dock's « Filtres » pill: the query and two filters named, « +N » for the rest, the count at its right end", async () => {
    setViewport(390);
    searchListings.mockResolvedValue(results());
    await renderPage({ q: "oyono", condition: ["NEW", "LIKE_NEW"], city: "DOUALA" });
    const open = screen.getByRole("button", { name: "Filtres de « oyono », 3 actifs : Neuf, Comme neuf, Douala. Tri : pertinence" });
    expect(open).toHaveAttribute("aria-haspopup", "dialog");
    expect(open.className).toMatch(/(^|\s)glass(\s|$)/);
    // The badge trails the pill, pushed to its right end, never over the icon.
    const badge = open.querySelector<HTMLElement>("[data-slot=search-filter-count]")!;
    expect(badge).toHaveTextContent("3");
    expect(open.lastElementChild).toBe(badge);
    expect(badge).toHaveClass("ml-auto", "shrink-0", "bg-accent", "animate-bs-pop");
    // The labels give way, « +N » never does.
    const summary = open.querySelector<HTMLElement>("[data-slot=search-dock-summary]")!;
    expect(summary.children[0]).toHaveTextContent("« oyono » · Neuf, Comme neuf");
    expect(summary.children[0]).toHaveClass("truncate");
    expect(summary.children[1]).toHaveTextContent("+1");
    expect(summary.children[1]).toHaveClass("shrink-0");
    // The old bar (a search field and a dark square) is gone: one control.
    expect(document.querySelector("[data-slot=search-results-bar]")).toBeNull();
  });

  it("the dock steps down into the tab bar's place while the reader goes down", async () => {
    setViewport(390);
    searchListings.mockResolvedValue(results());
    await renderPage({ q: "oyono" });
    const dock = document.querySelector<HTMLElement>("[data-slot=search-dock]")!;
    // Down into the tab bar's place only while the tab bar is away: a focus inside it brings it
    // back, and the dock stays above it, never over the focused tab (review 06-02 round 2).
    expect(dock).toHaveClass(
      "fixed",
      "bottom-[calc(96px+env(safe-area-inset-bottom))]",
      "[html[data-bars-hidden]:not(:has([data-slot=tab-bar]:focus-within))_&]:translate-y-[80px]",
      "desktop:hidden",
    );
    expect(dock.className).not.toMatch(/\[html\[data-bars-hidden\]_&\]:translate-y-\[80px\]/);
    // Nothing selected: no badge, the summary says so.
    expect(dock.querySelector("[data-slot=search-filter-count]")).toBeNull();
    expect(dock.querySelector("[data-slot=search-dock-summary]")).toHaveTextContent("« oyono »");
  });

  describe("the dock's ↑ bubble", () => {
    const motion = (reduced: boolean) => {
      const base = window.matchMedia;
      window.matchMedia = (query: string) =>
        query.includes("prefers-reduced-motion") ? ({ matches: reduced, media: query, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList) : base(query);
    };
    const away = async (on: boolean) => {
      await act(async () => {
        if (on) document.documentElement.setAttribute("data-away", "");
        else document.documentElement.removeAttribute("data-away");
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    };
    beforeEach(() => () => document.documentElement.removeAttribute("data-away"));

    it("appears past the threshold, flies in and bumps the pill, then leaves; inert while hidden", async () => {
      setViewport(390);
      motion(false);
      searchListings.mockResolvedValue(results());
      await renderPage({ q: "oyono" });
      const dock = document.querySelector<HTMLElement>("[data-slot=search-dock]")!;
      const bubble = screen.getByRole("button", { name: "Haut de page", hidden: true });
      expect(bubble).toHaveAttribute("inert");
      expect(bubble).toHaveAttribute("tabindex", "-1");
      expect(bubble).toHaveClass("invisible", "opacity-0");

      await away(true);
      expect(dock).toHaveAttribute("data-merged");
      expect(dock).toHaveAttribute("data-phase", "join");
      expect(bubble).not.toHaveAttribute("inert");
      expect(bubble).toHaveClass("visible", "glass", "rounded-full", "size-[52px]", "left-[calc(100%+8px)]", "animate-bs-dock-join");
      expect(screen.getByRole("button", { name: /^Filtres de/ })).toHaveClass("animate-bs-dock-hit");
      // The pair shifts by half the bubble, so both stay centred.
      expect(bubble.parentElement).toHaveClass("-translate-x-[30px]");
      // jsdom has no AnimationEvent, so React listens for the prefixed name: send both.
      fireEvent.animationEnd(bubble);
      fireEvent(bubble, new Event("webkitAnimationEnd", { bubbles: true }));
      expect(dock).not.toHaveAttribute("data-phase");

      await away(false);
      expect(dock).not.toHaveAttribute("data-merged");
      expect(dock).toHaveAttribute("data-phase", "leave");
      expect(bubble).toHaveClass("animate-bs-dock-leave");
      expect(bubble).toHaveAttribute("inert");
    });

    it("with less motion: no flight and no bump, a fade in place", async () => {
      setViewport(390);
      motion(true);
      searchListings.mockResolvedValue(results());
      await renderPage({ q: "oyono" });
      const dock = document.querySelector<HTMLElement>("[data-slot=search-dock]")!;
      const bubble = screen.getByRole("button", { name: "Haut de page", hidden: true });
      await away(true);
      expect(dock).toHaveAttribute("data-merged");
      expect(dock).not.toHaveAttribute("data-phase");
      expect(bubble.className).not.toMatch(/animate-bs-dock/);
      expect(bubble).toHaveClass("motion-reduce:translate-x-0", "motion-reduce:scale-100", "motion-reduce:duration-150", "motion-reduce:ease-linear");
      // The reset's selector is the drop's, so it is as specific and wins under the media query
      // (a plain `[html[data-bars-hidden]_&]` reset lost to it: seen in cdt, review 06-02 round 2).
      const drop = "[html[data-bars-hidden]:not(:has([data-slot=tab-bar]:focus-within))_&]";
      expect(dock).toHaveClass("motion-reduce:transition-none", `${drop}:translate-y-[80px]`, `motion-reduce:${drop}:translate-y-0`);
    });
  });

  it("clear the filters from the empty state", async () => {
    searchListings.mockResolvedValue(results({ total: 0, shops: 0, items: [] }));
    await renderPage({ q: "oyono", condition: "ACCEPTABLE", city: "DOUALA" });

    expect(screen.getByRole("heading", { name: "Aucun livre ne correspond à ces filtres." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", "/search?q=oyono");
    // As tall as a page, even empty; the filters stay, to loosen one instead.
    const empty = document.querySelector("[data-slot=search-filtered-empty]")!;
    expect(empty.className).toMatch(/flex-1/);
    expect(empty.closest("section")?.className).toMatch(/min-h-\[calc\(100svh/);
    expect(screen.getByRole("complementary", { name: "Filtres" })).toBeInTheDocument();
  });

  describe("only the books scroll", () => {
    it("a computer: the band holds under the nav and turns to glass once scrolled; the column scrolls on its own; both slide with the nav", async () => {
      searchListings.mockResolvedValue(results());
      await renderPage({ q: "oyono", condition: "NEW" });

      // The band: held under the 70 px nav (60 px on a phone), bare at rest, one glass with the nav once the page scrolls.
      const band = document.querySelector<HTMLElement>("[data-slot=search-band]")!;
      expect(band).toHaveClass(
        "sticky",
        "top-15",
        "desktop:top-[70px]",
        "before:bg-paper",
        "before:border-line",
        "[html[data-scrolled]_&]:before:glass-bar",
        "[html[data-scrolled]_&]:before:border-transparent",
        // Moved by translate, never by `top`, with the nav's curve and time.
        "duration-300",
        "ease-out",
        // Unless a focus inside the nav brought it back: then the band stays under it (review 06-02 round 2).
        "[html[data-bars-hidden]:not(:has([data-slot=top-nav]:focus-within))_&]:-translate-y-[60px]",
        "desktop:[html[data-bars-hidden]:not(:has([data-slot=top-nav]:focus-within))_&]:-translate-y-[70px]",
      );
      // Its one row: never grows (7rem, the border's pixel under the rayons' line).
      expect(band.firstElementChild).toHaveClass("desktop:h-[calc(7rem+1px)]", "desktop:grid-cols-[240px_minmax(0,1fr)]", "z-1");
      expect(within(band).getAllByRole("heading", { level: 1 })).toHaveLength(1);
      expect(within(band).getByRole("navigation", { name: "Rayons" })).toBeInTheDocument();
      expect(within(band).getByRole("button", { name: "Trier : pertinence" })).toBeInTheDocument();
      expect(within(band).getByRole("list", { name: "Filtres actifs" })).toBeInTheDocument();
      expect(within(band).queryByRole("link", { name: /Livre 1/ })).toBeNull();
      // No sentinel any more: the stuck look is the shell's `data-scrolled`.
      expect(document.querySelector("[data-slot=search-results-head-sentinel]")).toBeNull();

      // The column: held under the band, a screen tall, its families in a ScrollArea that never chains to the page.
      const column = screen.getByRole("complementary", { name: "Filtres" });
      expect(column).toHaveClass("sticky", "top-[calc(70px+7rem)]", "h-[calc(100svh-70px-7rem)]");
      expect(column.className).not.toMatch(/border-r/);
      const away = "[html[data-bars-hidden]:not(:has([data-slot=top-nav]:focus-within))_&]";
      expect(column).toHaveClass(`${away}:-translate-y-[70px]`, `${away}:h-[calc(100svh-7rem)]`);
      // The height steps once the slide is over, never animated.
      expect(column).toHaveClass(`${away}:[transition:translate_300ms_ease-out,height_0s_300ms]`);
      const scroll = column.querySelector<HTMLElement>("[data-slot=scroll-area]")!;
      expect(scroll).toHaveClass("h-full");
      expect(column.querySelector("[data-slot=scroll-area-viewport]")).toHaveClass("overscroll-contain");
      expect(within(scroll).getByRole("group", { name: "État" })).toBeInTheDocument();
      // The family names are serif words, no more uppercase head in the column.
      expect(within(column).queryByRole("heading")).toBeNull();
      expect(within(scroll).getByRole("group", { name: "État" }).querySelector("legend")).toHaveClass("font-serif", "text-[21px]");
    });

    it("a phone: the title scrolls away, the band holds only the rayons under the 60 px nav", async () => {
      setViewport(390);
      searchListings.mockResolvedValue(results());
      await renderPage({ q: "oyono" });
      const head = document.querySelector<HTMLElement>("[data-slot=search-phone-head]")!;
      expect(head).toHaveTextContent("14 livres · 3 boutiques");
      expect(head.className).not.toMatch(/sticky/);
      const band = document.querySelector<HTMLElement>("[data-slot=search-band]")!;
      expect(band.compareDocumentPosition(head) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
      // On a phone the band's heads are hidden, the rayons (a sideways ScrollArea) hold.
      expect(band.querySelector("[data-slot=search-rail-head]")).toHaveClass("hidden", "desktop:flex");
      expect(within(band).getByRole("heading", { level: 1 }).parentElement).toHaveClass("hidden", "desktop:flex");
      expect(within(band).getByRole("navigation", { name: "Rayons" }).querySelector("[data-slot=scroll-area-scrollbar]")?.getAttribute("data-orientation") ?? "horizontal").toBe(
        "horizontal",
      );
    });
  });

  describe("many filters on the band's one line", () => {
    const widths = (row: number, item: number, more: number) => {
      const spy = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
        if (this.dataset.measure === "filter") return item;
        if (this.dataset.measure === "more") return more;
        return 0;
      });
      const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
        return this.parentElement?.dataset.slot === "search-rail-head" || this.classList.contains("h-[26px]") ? row : 0;
      });
      return () => {
        spy.mockRestore();
        width.mockRestore();
      };
    };

    it("fitCount: all when they fit, else as many as leave room for « +N »", async () => {
      const { fitCount } = await import("@/components/search/search-filters");
      // Three need 60 × 3 + 14 × 2 = 208 px: not in 200, so two and « +1 » (178 px).
      expect(fitCount(200, [60, 60, 60], 14, 30)).toBe(2);
      expect(fitCount(208, [60, 60, 60], 14, 30)).toBe(3);
      // 60 + 14 + 60 + 14 + 30 = 178 ≤ 200; a third would be 252.
      expect(fitCount(200, [60, 60, 60, 60], 14, 30)).toBe(2);
      expect(fitCount(40, [60, 60], 14, 30)).toBe(0);
    });

    it("what does not fit is a « +N » that opens every filter in a glass panel; removing the last one closes it", async () => {
      const restore = widths(200, 60, 30);
      try {
        searchListings.mockResolvedValue(results());
        await renderPage({ q: "oyono", condition: ["NEW", "LIKE_NEW", "VERY_GOOD", "GOOD"], city: "DOUALA" });
        const railHead = document.querySelector<HTMLElement>("[data-slot=search-rail-head]")!;
        const line = within(railHead).getByRole("list", { name: "Filtres actifs" });
        expect(within(line).getAllByRole("button").map((button) => button.textContent)).toEqual(["Neuf", "Comme neuf"]);
        expect(line.parentElement).toHaveClass("h-[26px]", "overflow-hidden", "whitespace-nowrap");
        const more = within(railHead).getByRole("button", { name: "3 autres filtres actifs" });
        expect(more).toHaveTextContent("+3");
        expect(more).toHaveAttribute("aria-haspopup", "dialog");
        expect(more).toHaveAttribute("aria-expanded", "false");

        await userEvent.click(more);
        expect(more).toHaveAttribute("aria-expanded", "true");
        const panel = document.querySelector<HTMLElement>("[data-slot=active-filters-panel]")!;
        expect(panel).toHaveClass("glass-panel", "rounded-dialog");
        const all = within(panel).getByRole("list", { name: "Filtres actifs" });
        expect(within(all).getAllByRole("button").map((button) => button.textContent)).toEqual(["Neuf", "Comme neuf", "Très bon état", "Bon état", "Douala"]);
        await userEvent.click(within(all).getByRole("button", { name: "Retirer le filtre Douala" }));
        expect(push).toHaveBeenLastCalledWith("/search?q=oyono&condition=NEW&condition=LIKE_NEW&condition=VERY_GOOD&condition=GOOD", { scroll: false });
        // Another one is left: the panel stays open.
        expect(more).toHaveAttribute("aria-expanded", "true");
        await userEvent.click(within(panel).getByRole("button", { name: "Tout effacer" }));
        expect(push).toHaveBeenLastCalledWith("/search?q=oyono", { scroll: false });
        expect(more).toHaveAttribute("aria-expanded", "false");
      } finally {
        restore();
      }
    });

    it("with one filter in force, removing it from the panel closes it", async () => {
      const restore = widths(20, 60, 30);
      try {
        searchListings.mockResolvedValue(results());
        await renderPage({ q: "oyono", city: "DOUALA" });
        const more = screen.getByRole("button", { name: "1 autre filtre actif" });
        await userEvent.click(more);
        const panel = document.querySelector<HTMLElement>("[data-slot=active-filters-panel]")!;
        await userEvent.click(within(panel).getByRole("button", { name: "Retirer le filtre Douala" }));
        expect(push).toHaveBeenLastCalledWith("/search?q=oyono", { scroll: false });
        expect(more).toHaveAttribute("aria-expanded", "false");
      } finally {
        restore();
      }
    });
  });

  it("the shop list says when it is limited to the best-stocked shops", async () => {
    searchListings.mockResolvedValue(results({ facets: { ...facets, storesTotal: 42 } }));
    await renderPage({ q: "oyono" });
    const shops = within(screen.getByRole("complementary", { name: "Filtres" })).getByRole("group", { name: "Boutique" });
    expect(shops).toHaveTextContent("Les 1 boutiques les mieux fournies, sur 42");
    searchListings.mockResolvedValue(results({ facets: { ...facets, storesTotal: 1 } }));
    const { container } = await renderPage({ q: "dumas" });
    expect(container).not.toHaveTextContent("les mieux fournies");
  });

  it("a rayon alone is a search; nothing at all is the search's start", async () => {
    searchListings.mockResolvedValue(results({ query: null }));
    await renderPage({ rayon: "SCOLAIRE" });
    expect(searchListings).toHaveBeenCalledWith(null, 1, expect.objectContaining({ rayon: "SCOLAIRE" }));
    for (const title of screen.getAllByRole("heading", { level: 1 })) expect(title).toHaveTextContent("Scolaire");

    searchListings.mockClear();
    await renderPage({ sort: "price-asc" });
    expect(searchListings).not.toHaveBeenCalled();
  });
});
