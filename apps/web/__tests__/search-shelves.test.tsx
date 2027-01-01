import type { BookCard, DiscoverData, SearchResults } from "@binah/openapi-client";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../messages/en.json";
import fr from "../messages/fr.json";

const searchListings = vi.fn<(q: string, page: number) => Promise<SearchResults>>();
vi.mock("@/lib/search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/search")>()),
  searchListings: (q: string, page: number) => searchListings(q, page),
}));
vi.mock("@/lib/api", () => ({ visitorApi: async () => ({}), api: {} }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: React.ReactNode }) => children }));
const getDiscover = vi.fn();
vi.mock("@/lib/discover", () => ({ getDiscover: (lang: string) => getDiscover(lang) }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/search",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
}));

const { default: SearchPage } = await import("@/app/[locale]/(reader)/search/page");
const { Shelf } = await import("@/components/search/shelves");
const { addRecentSearch, clearRecentSearches } = await import("@/lib/recent-searches");

const withIntl = (node: ReactNode, locale: "fr" | "en" = "fr") => (
  <NextIntlClientProvider locale={locale} messages={locale === "fr" ? fr : en}>
    {node}
  </NextIntlClientProvider>
);

const card = (slug: string, over: Partial<BookCard> = {}): BookCard => ({
  slug,
  title: `Livre ${slug}`,
  author: "Mongo Beti",
  photoUrl: null,
  photoIsCover: false,
  shopsCount: 1,
  minPriceXaf: 3000,
  matchedAlias: null, titleLanguage: null,
  languages: ["fr"],
  ...over,
});
const results = (query: string, count: number): SearchResults => ({
  query,
  page: 1,
  pageSize: 24,
  total: count,
  shops: count,
  next: null,
  items: Array.from({ length: count }, (_, i) => card(`${query.replace(/\W/g, "")}-${i}`)),
  facets: null,
});
const discover: DiscoverData = {
  popular: [card("a", { shopsCount: 1 }), card("b", { shopsCount: 4 })].map((book, i) => ({ ...book, badge: i === 0 ? "MUCH_ASKED" : "MANY_SHOPS" })),
  rayons: [{ rayon: "ROMANS", books: [{ ...card("a"), badge: "MUCH_ASKED" }] }],
};

async function renderIdle() {
  const element = await SearchPage({ searchParams: Promise.resolve({}) });
  // The page streams its shelves (an async component): rendered inside an awaited `act`, its Suspense
  // settles even when a sliding row updates its own state after mounting.
  return act(async () => render(withIntl(element)));
}
const shelfTitles = () => [...document.querySelectorAll("[data-slot=shelf] h2")].map((h) => h.textContent);

describe("the idle search page's shelves (story 16-03)", () => {
  beforeEach(() => {
    searchListings.mockReset();
    getDiscover.mockReset();
    refresh.mockClear();
    clearRecentSearches();
  });
  afterEach(() => clearRecentSearches());

  it("criterion 4: a shelf per recent search with results, before « Les plus demandés »; « Effacer » removes them", async () => {
    for (const query of ["poésie", "xyz", "mongo beti"]) addRecentSearch(query);
    const counts: Record<string, number> = { "mongo beti": 5, xyz: 0, poésie: 2 };
    searchListings.mockImplementation(async (q) => results(q, counts[q] ?? 0));
    getDiscover.mockResolvedValue({ ok: true, data: discover });
    await renderIdle();

    await waitFor(() => expect(shelfTitles()).toEqual(["Pour « mongo beti »", "Pour « poésie »", "Les plus demandés", "Romans"]));
    expect(searchListings.mock.calls.map(([q, page]) => [q, page])).toEqual([
      ["mongo beti", 1],
      ["xyz", 1],
      ["poésie", 1],
    ]);
    const mongo = screen.getByRole("list", { name: "Livres : Pour « mongo beti »" });
    expect(within(mongo).getAllByRole("link", { name: /^Livre / })).toHaveLength(5);
    const poesie = screen.getByRole("list", { name: "Livres : Pour « poésie »" });
    expect(within(poesie).getAllByRole("link", { name: /^Livre / })).toHaveLength(2);
    // The short row ends with « Tout voir » to that search, never an empty slot.
    const tiles = within(poesie).getAllByRole("link", { name: "Tout voir : Pour « poésie »" });
    for (const tile of tiles) expect(tile).toHaveAttribute("href", "/search?q=po%C3%A9sie");
    expect(poesie.querySelector("[data-slot=shelf-end]")).toHaveClass("desktop:col-span-4");
    // A rayon's shelf opens its rayon.
    expect(screen.getAllByRole("link", { name: "Tout voir : Romans" })[0]).toHaveAttribute("href", "/search?rayon=ROMANS");

    await userEvent.click(screen.getByRole("button", { name: "Effacer les recherches récentes" }));
    await waitFor(() => expect(shelfTitles()).toEqual(["Les plus demandés", "Romans"]));
  });

  it("criterion 4: the first 3 recent searches with results of the 5 kept, a search named « constructor » included", async () => {
    for (const query of ["quatre", "trois", "deux", "vide", "constructor"]) addRecentSearch(query);
    const counts: Record<string, number> = { constructor: 1, vide: 0, deux: 2, trois: 3, quatre: 4 };
    searchListings.mockImplementation(async (q) => results(q, Object.hasOwn(counts, q) ? counts[q]! : 0));
    getDiscover.mockResolvedValue({ ok: true, data: discover });
    await renderIdle();

    await waitFor(() => expect(shelfTitles()).toEqual(["Pour « constructor »", "Pour « deux »", "Pour « trois »", "Les plus demandés", "Romans"]));
    // « vide » had nothing, so « trois » took its place; « quatre » was never asked.
    expect(searchListings.mock.calls.map(([q]) => q)).toEqual(["constructor", "vide", "deux", "trois"]);
    expect(document.querySelector("[data-slot=shelves-loading]")).toBeNull();
  });

  it("story 15-14, criterion 11: the shelves are asked in the page's language", async () => {
    getDiscover.mockResolvedValue({ ok: true, data: discover });
    await SearchPage({ searchParams: Promise.resolve({}), params: Promise.resolve({ locale: "en" }) });
    expect(getDiscover).toHaveBeenLastCalledWith("en");
    await SearchPage({ searchParams: Promise.resolve({}) });
    expect(getDiscover).toHaveBeenLastCalledWith("fr");
  });

  it("criterion 5: skeleton rows while the shelves load, the chips usable", async () => {
    let answer: (value: unknown) => void = () => {};
    getDiscover.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await renderIdle();
    expect(screen.getByRole("navigation", { name: "Suggestions" })).toBeInTheDocument();
    expect(document.querySelector("[data-slot=shelves-loading]")).not.toBeNull();
    expect(screen.getByText("Chargement des rayons…")).toBeInTheDocument();
    await act(async () => answer({ ok: true, data: discover }));
    expect(await screen.findByRole("heading", { level: 2, name: "Les plus demandés" })).toBeInTheDocument();
    expect(document.querySelector("[data-slot=shelves-loading]")).toBeNull();
  });

  it("criterion 5: the API down keeps the chips and « Réessayer » asks again", async () => {
    getDiscover.mockResolvedValue({ ok: false });
    await renderIdle();
    const retry = await screen.findByRole("button", { name: "Réessayer" });
    expect(screen.getByRole("navigation", { name: "Suggestions" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Chercher" })).toBeInTheDocument();
    await userEvent.click(retry);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("criterion 5: nothing in stock is an honest empty state with « Vendre un livre », never a made-up book", async () => {
    getDiscover.mockResolvedValue({ ok: true, data: { popular: [], rayons: [] } });
    await renderIdle();
    expect(await screen.findByRole("heading", { level: 2, name: "Aucun livre en vente pour l’instant" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Vendre un livre" })).toHaveAttribute("href", "/sell");
    expect(screen.queryByRole("link", { name: /^Livre / })).toBeNull();
  });

  it("criterion 6: each badge's words in fr and en, one at most, read after the author", () => {
    const books = [
      { ...card("much"), badge: "MUCH_ASKED" as const },
      { ...card("new"), badge: "NEW" as const },
      { ...card("many", { shopsCount: 3 }), badge: "MANY_SHOPS" as const },
      { ...card("none"), badge: null },
    ];
    const badges = () => [...document.querySelectorAll("[data-slot=book-badge]")].map((b) => b.textContent);
    const view = render(withIntl(<Shelf title="Les plus demandés" books={books} />));
    expect(badges()).toEqual(["Très demandé", "Nouveau", "Dans 3 boutiques"]);
    for (const link of screen.getAllByRole("link", { name: /^Livre / })) expect(link.querySelectorAll("[data-slot=book-badge]").length).toBeLessThanOrEqual(1);
    // The link's name starts with the title; the badge is read after the author.
    expect(screen.getByRole("link", { name: /^Livre new.*Mongo Beti.*Nouveau/ })).toBeInTheDocument();
    view.unmount();

    render(withIntl(<Shelf title="Most asked for" books={books} />, "en"));
    expect(badges()).toEqual(["Much asked for", "New", "In 3 shops"]);
    // A short popular shelf ends with the invitation to sell (nothing behind it to « see all »).
    expect(screen.getByRole("link", { name: "Sell a book" })).toHaveAttribute("href", "/sell");
  });
});
