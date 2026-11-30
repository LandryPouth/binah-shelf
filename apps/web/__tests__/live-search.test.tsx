import type { SearchResults, SuggestResults } from "@binah/openapi-client";
import { createApiClient } from "@binah/openapi-client";
import { setViewport } from "@binah/ui/test/viewport";
import { render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";

const suggestListings = vi.fn<(q: string, signal: AbortSignal) => Promise<SuggestResults>>();
const searchListings = vi.fn<(q: string, page: number) => Promise<SearchResults>>();
vi.mock("@/lib/search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/search")>()),
  suggestListings: (q: string, signal: AbortSignal) => suggestListings(q, signal),
  searchListings: (q: string, page: number) => searchListings(q, page),
}));
vi.mock("@/lib/api", () => ({ visitorApi: async () => ({}) }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: React.ReactNode }) => children }));
const push = vi.fn();
const location = { pathname: "/", query: "" };
vi.mock("next/navigation", () => ({
  usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(location.query),
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}));

const { ReaderTopNav } = await import("@/components/shell/reader-navigation");
const { Hero } = await import("@/components/home/hero");
const { default: SearchPage } = await import("@/app/(reader)/search/page");
const { SearchIdle } = await import("@/app/(reader)/search/idle");
const { addRecentSearch, readRecentSearches, RECENT_SEARCHES_KEY } = await import("@/lib/recent-searches");
const { suggestListings: realSuggest } = await vi.importActual<typeof import("@/lib/search")>("@/lib/search");

const STORES = ["Les Bouquins d’Essos", "Page 237", "Kiosque Mokolo", "Feuillets"];
const TITLES = ["Ville cruelle", "Le Pauvre Christ de Bomba", "Mission terminée", "Perpétue et l’habitude du malheur"];
const items = TITLES.map((title, index) => ({
  listingId: `00000000-0000-4000-8000-00000000000${index}`,
  book: { slug: `livre-${index}`, title, author: "Mongo Beti" },
  store: { slug: `boutique-${index}`, name: STORES[index]!, district: "Bastos" },
  condition: (["GOOD", "NEW", "GOOD", "LIKE_NEW"] as const)[index]!,
  photoUrl: null,
  priceXaf: [2000, 6500, 3000, 4200][index]!,
}));
const suggestion = (query: string): SuggestResults => ({ query, total: 37, items, authors: [{ name: "Mongo Beti", books: 9, shops: 5 }] });

function withIntl(ui: React.ReactNode) {
  return <NextIntlClientProvider locale="fr" messages={messages}>{ui}</NextIntlClientProvider>;
}

beforeEach(() => {
  location.pathname = "/";
  location.query = "";
  push.mockReset();
  suggestListings.mockReset();
  suggestListings.mockImplementation(async (q) => suggestion(q));
  searchListings.mockReset();
  window.localStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe("the live search in the bar at 1440 px", () => {
  beforeEach(() => setViewport(1440));

  it("dropdown rows and count match the full search", async () => {
    location.pathname = "/books/une-vie-de-boy";
    const user = userEvent.setup();
    render(withIntl(<ReaderTopNav />));
    const field = screen.getByRole("combobox", { name: "Rechercher un livre, un auteur, un ISBN" });
    await user.type(field, "mongo");
    const list = await screen.findByRole("listbox", { name: "Résultats pour « mongo »" });
    // Nothing was asked for « m »; the last request is « mongo ».
    expect(suggestListings.mock.calls.map(([q]) => q)).not.toContain("m");
    expect(suggestListings).toHaveBeenLastCalledWith("mongo", expect.any(AbortSignal));

    const books = within(within(list).getByRole("group", { name: "Livres" })).getAllByRole("option");
    expect(books).toHaveLength(4);
    expect(books[0]).toHaveTextContent("Ville cruelle");
    expect(books[0]).toHaveTextContent("Mongo Beti · chez Les Bouquins d’Essos");
    expect(books[0]).toHaveTextContent(/2\s000 FCFA/);
    expect(books[0]).toHaveTextContent("Bon état");
    expect(books[1]).toHaveTextContent("Neuf");
    expect(books[0]).toHaveAttribute("href", "/books/livre-0?listing=00000000-0000-4000-8000-000000000000");
    const author = within(within(list).getByRole("group", { name: "Auteur" })).getByRole("option");
    expect(author).toHaveTextContent("MBMongo Beti9 livres · 5 libraires");
    expect(author).toHaveAttribute("href", "/search?q=Mongo+Beti");
    expect(screen.queryByText("Recherches proches")).toBeNull();

    const all = screen.getByRole("link", { name: /Voir les 37 résultats pour « mongo »/ });
    expect(all).toHaveAttribute("href", "/search?q=mongo");
    expect(all).toHaveTextContent("Entrée ↵");
    expect(screen.getByRole("status")).toHaveTextContent("37 résultats pour « mongo »");

    // N is the results page's count: the API answers both from the same matches (search e2e).
    searchListings.mockResolvedValue({ query: "mongo", page: 1, pageSize: 24, total: 37, books: 12, shops: 5, next: "x", items });
    render(withIntl(await SearchPage({ searchParams: Promise.resolve({ q: "mongo" }) })));
    expect(screen.getByText("37 exemplaires · 5 boutiques")).toBeInTheDocument();
  });

  it("↓ ↓ Enter opens the second copy; Escape closes and keeps the text; Enter with no row opens the results", async () => {
    const user = userEvent.setup();
    location.pathname = "/stores";
    render(withIntl(<ReaderTopNav />));
    const field = screen.getByRole("combobox", { name: "Rechercher un livre, un auteur, un ISBN" });
    await user.type(field, "mongo");
    await screen.findByRole("listbox");
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(push).toHaveBeenCalledWith("/books/livre-1?listing=00000000-0000-4000-8000-000000000001");

    await user.type(field, "{Backspace}o");
    await screen.findByRole("listbox");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(field).toHaveValue("mongo");
    expect(field).toHaveFocus();

    const form = field.closest("form")!;
    const submitted = vi.fn((event: SubmitEvent) => event.preventDefault());
    form.addEventListener("submit", submitted);
    await user.keyboard("{Enter}");
    expect(submitted).toHaveBeenCalledOnce();
    expect(form).toHaveAttribute("action", "/search");
    expect(new FormData(form).get("q")).toBe("mongo");
    // The full search is remembered in this browser.
    expect(readRecentSearches()).toEqual(["mongo"]);
  });
});

describe("the hero's search at 1440 px", () => {
  beforeEach(() => setViewport(1440));

  it("hero field opens the same dropdown", async () => {
    const user = userEvent.setup();
    render(withIntl(<Hero shelf={null} failed={false} />));
    const form = document.querySelector<HTMLFormElement>("search > form[data-hero-search]")!;
    const field = within(form).getByRole("combobox", { name: "Rechercher un livre" });
    await user.type(field, "mongo");
    const list = await screen.findByRole("listbox", { name: "Résultats pour « mongo »" });
    expect(within(list).getAllByRole("option")).toHaveLength(5);
    expect(screen.getByRole("link", { name: /Voir les 37 résultats pour « mongo »/ })).toBeInTheDocument();
    expect(field).toHaveAttribute("aria-controls", list.id);
    expect(form).toHaveAttribute("action", "/search");
  });
});

describe("the live search at 390 px", () => {
  beforeEach(() => setViewport(390));

  it("the bar's search icon and the hero's field are triggers: each opens the drawer, field focused, results under it", async () => {
    const user = userEvent.setup();
    const view = render(withIntl(<ReaderTopNav />));
    const icon = screen.getByRole("link", { name: "Rechercher" });
    await user.click(icon);
    let drawer = await screen.findByRole("dialog", { name: "Rechercher" });
    let field = within(drawer).getByRole("combobox", { name: "Rechercher un livre, un auteur, un ISBN" });
    await waitFor(() => expect(field).toHaveFocus());
    expect(within(drawer).getByText("Un titre, un auteur, une matière… ou une simple envie.")).toBeInTheDocument();
    await user.type(field, "mongo");
    const list = await within(drawer).findByRole("listbox", { name: "Résultats pour « mongo »" });
    expect(within(list).getAllByRole("option")).toHaveLength(4);
    expect(within(drawer).getByRole("link", { name: "Voir les 37 résultats" })).toHaveAttribute("href", "/search?q=mongo");
    expect(field.closest("form")).toHaveAttribute("action", "/search");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(icon).toHaveFocus());
    view.unmount();

    // The home's hero field: on a phone a trigger too, which links to /search without JavaScript.
    render(withIntl(<Hero shelf={null} failed={false} />));
    const trigger = screen.getByRole("link", { name: "Rechercher un livre" });
    expect(trigger).toHaveAttribute("href", "/search");
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    await user.click(trigger);
    drawer = await screen.findByRole("dialog", { name: "Rechercher" });
    field = within(drawer).getByRole("combobox", { name: "Rechercher un livre" });
    await waitFor(() => expect(field).toHaveFocus());
    await user.type(field, "mongo");
    expect(await within(drawer).findByRole("listbox", { name: "Résultats pour « mongo »" })).toBeInTheDocument();
  });

  it("idle page chips and recent searches, storage blocked", async () => {
    for (const query of ["Le Monde s’effondre", "Annales BEPC 2025", "Djaïli Amadou Amal"]) addRecentSearch(query);
    const view = render(withIntl(<SearchIdle />));
    expect(screen.getByRole("heading", { level: 1, name: "Chercher" })).toBeInTheDocument();
    expect(screen.getByText("Un titre, un auteur, une matière… ou une simple envie.")).toBeInTheDocument();
    const chips = within(screen.getByRole("navigation", { name: "Suggestions" })).getAllByRole("link");
    // Word chips only: the board's filter chips wait for story 06-02's filters.
    expect(chips.map((chip) => chip.textContent)).toEqual([
      "Programme de 3e",
      "Littérature camerounaise",
      "Prix Goncourt",
      "BD & mangas",
      "Romans courts",
      "Poésie",
      "Développement personnel",
      "Mongo Beti",
      "Manuels Tle C",
    ]);
    for (const filter of [/Moins de/, /Près de/, /Occasion/, /en anglais/]) expect(screen.queryByRole("link", { name: filter })).toBeNull();
    expect(chips[0]).toHaveTextContent("Programme de 3e");
    expect(chips[0]).toHaveAttribute("href", "/search?q=Programme+de+3e");
    expect(screen.getByRole("link", { name: "BD & mangas" })).toHaveAttribute("href", "/search?q=BD+mangas");
    // The board's « Ce qu'on cherche à Yaoundé » needs search statistics: not shown.
    expect(screen.queryByText(/Ce qu’on cherche/)).toBeNull();

    const recent = await screen.findByRole("region", { name: "Récentes" });
    const rows = within(recent).getAllByRole("link");
    expect(rows.map((row) => row.textContent)).toEqual(["Djaïli Amadou Amal↖", "Annales BEPC 2025↖", "Le Monde s’effondre↖"]);
    expect(rows[0]).toHaveAttribute("href", "/search?q=Dja%C3%AFli+Amadou+Amal");
    await userEvent.click(within(recent).getByRole("button", { name: "Effacer les recherches récentes" }));
    expect(screen.queryByRole("region", { name: "Récentes" })).toBeNull();
    expect(window.localStorage.getItem(RECENT_SEARCHES_KEY)).toBeNull();
    view.unmount();

    // Storage blocked (private mode, a policy): the page renders, without « Récentes ».
    addRecentSearch("Mongo Beti");
    const blocked = vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    render(withIntl(<SearchIdle />));
    expect(screen.getByRole("heading", { level: 1, name: "Chercher" })).toBeInTheDocument();
    await waitFor(() => expect(blocked).toHaveBeenCalled());
    expect(screen.queryByRole("region", { name: "Récentes" })).toBeNull();
    expect(() => addRecentSearch("Oyono")).not.toThrow();
  });
});

describe("recent searches of this browser", () => {
  it("newest first, once each whatever the case, at most 5, only valid queries", () => {
    for (const query of ["un", "deux", "trois", "quatre", "cinq", "six", "DEUX", "  ", "a".repeat(101)]) addRecentSearch(query);
    expect(readRecentSearches()).toEqual(["DEUX", "six", "cinq", "quatre", "trois"]);
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(["ok", 3, { x: 1 }, " "]));
    expect(readRecentSearches()).toEqual(["ok"]);
    window.localStorage.setItem(RECENT_SEARCHES_KEY, "{not json");
    expect(readRecentSearches()).toBeNull();
  });
});

describe("suggestListings", () => {
  it("asks GET /v1/search/suggest with the query and the abort signal", async () => {
    const fetch = vi.fn(async (_request: Request) => new Response(JSON.stringify(suggestion("mongo")), { headers: { "content-type": "application/json" } }));
    const controller = new AbortController();
    const answer = await realSuggest("mongo", controller.signal, createApiClient("http://api.test", { fetch: fetch as unknown as typeof globalThis.fetch }));
    expect(answer.total).toBe(37);
    const request = fetch.mock.calls[0]![0];
    expect(request.url).toBe("http://api.test/v1/search/suggest?q=mongo");
    expect(request.signal.aborted).toBe(false);
    controller.abort();
    expect(request.signal.aborted).toBe(true);

    const failing = vi.fn(async () => new Response(JSON.stringify({ error: { code: "INVALID_QUERY" } }), { status: 400, headers: { "content-type": "application/json" } }));
    await expect(realSuggest("m", controller.signal, createApiClient("http://api.test", { fetch: failing as unknown as typeof globalThis.fetch }))).rejects.toThrow(/400/);
  });
});
