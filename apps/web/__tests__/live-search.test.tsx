import type { SearchResults, SuggestResults } from "@binah/openapi-client";
import { createApiClient } from "@binah/openapi-client";
import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
// The search panel's shelf asks the API from the browser (panel-shelf.tsx): nothing in stock here.
const askDiscover = vi.fn(async (_path: string) => ({ data: { popular: [], rayons: [] }, response: new Response() }));
vi.mock("@binah/openapi-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@binah/openapi-client")>();
  return {
    ...actual,
    createApiClient: (base: string, options?: Parameters<typeof actual.createApiClient>[1]) => {
      const client = actual.createApiClient(base, options);
      return options ? client : { ...client, GET: (path: string, init: never) => (path === "/v1/discover" ? askDiscover(path) : client.GET(path as never, init)) };
    },
  };
});
const push = vi.fn();
const location = { pathname: "/", query: "" };
vi.mock("next/navigation", () => ({
  usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(location.query),
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}));

const { ReaderTopNav, ReaderTabBar } = await import("@/components/shell/reader-navigation");
const { Hero } = await import("@/components/home/hero");
const { default: SearchPage } = await import("@/app/[locale]/(reader)/search/page");
const { SearchIdle } = await import("@/app/[locale]/(reader)/search/idle");
const { LinkOrSearch } = await import("@/components/search/search-drawer-trigger");
const { addRecentSearch, readRecentSearches, RECENT_SEARCHES_KEY } = await import("@/lib/recent-searches");
const { suggestListings: realSuggest, quietAfterRateLimit, SuggestError } = await vi.importActual<typeof import("@/lib/search")>("@/lib/search");

/** Four books, as board Recherche-live (story 04-10: one row per book). */
const TITLES = ["Ville cruelle", "Le Pauvre Christ de Bomba", "Mission terminée", "Perpétue et l’habitude du malheur"];
const items = TITLES.map((title, index) => ({
  slug: `livre-${index}`,
  title,
  author: "Mongo Beti",
  photoUrl: null,
  photoIsCover: false,
  shopsCount: [3, 1, 2, 2][index]!,
  minPriceXaf: [2000, 6500, 3000, 4200][index]!,
  matchedAlias: null, titleLanguage: null,
  languages: ["fr"],
}));
const suggestion = (query: string): SuggestResults => ({ query, total: 9, items, authors: [{ name: "Mongo Beti", books: 9, shops: 5 }] });

function withIntl(ui: React.ReactNode) {
  return <NextIntlClientProvider locale="fr" messages={messages}>{ui}</NextIntlClientProvider>;
}

const FIELD = "Rechercher un livre, un auteur, un ISBN";
/** The bar's search on a computer: a link drawn as a field, which opens the panel. */
const barSearch = () => document.querySelector<HTMLAnchorElement>('[data-slot="top-nav-search"]')!;
/** The open panel and its field, focused. */
async function openedPanel() {
  const panel = await screen.findByRole("dialog", { name: "Rechercher" });
  const field = within(panel).getByRole("combobox", { name: FIELD });
  await waitFor(() => expect(field).toHaveFocus());
  return { panel, field };
}
async function openPanel(user: ReturnType<typeof userEvent.setup>, trigger: Element = barSearch()) {
  await user.click(trigger);
  return openedPanel();
}
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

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

  it("story 15-11: a book in several languages names them under its author; one language: nothing", async () => {
    suggestListings.mockImplementation(async (q) => ({ ...suggestion(q), items: [{ ...items[0]!, languages: ["fr", "en"] }, items[1]!] }));
    location.pathname = "/books/une-vie-de-boy";
    const user = userEvent.setup();
    render(withIntl(<ReaderTopNav />));
    const { field } = await openPanel(user);
    await user.type(field, "mongo");
    const list = await screen.findByRole("listbox", { name: "Résultats pour « mongo »" });
    const books = within(within(list).getByRole("group", { name: "Livres" })).getAllByRole("option");
    expect(books[0]).toHaveTextContent("Langues : Français, anglais");
    expect(books[1]).not.toHaveTextContent("Langues");
  });

  it("story 15-12: one language that is not the title's is said; the title's own is not", async () => {
    suggestListings.mockImplementation(async (q) => ({
      ...suggestion(q),
      items: [{ ...items[0]!, titleLanguage: "fr", languages: ["en"] }, { ...items[1]!, titleLanguage: "fr", languages: ["fr"] }],
    }));
    location.pathname = "/books/une-vie-de-boy";
    const user = userEvent.setup();
    render(withIntl(<ReaderTopNav />));
    const { field } = await openPanel(user);
    await user.type(field, "mongo");
    const list = await screen.findByRole("listbox", { name: "Résultats pour « mongo »" });
    const books = within(within(list).getByRole("group", { name: "Livres" })).getAllByRole("option");
    expect(books[0]).toHaveTextContent("Langues : Anglais");
    expect(books[1]).not.toHaveTextContent("Langues");
  });

  it("panel rows and count match the full search: one row per book", async () => {
    location.pathname = "/books/une-vie-de-boy";
    const user = userEvent.setup();
    render(withIntl(<ReaderTopNav />));
    const { panel, field } = await openPanel(user);
    await user.type(field, "mongo");
    const list = await screen.findByRole("listbox", { name: "Résultats pour « mongo »" });
    // Nothing was asked for « m »; the last request is « mongo ».
    expect(suggestListings.mock.calls.map(([q]) => q)).not.toContain("m");
    expect(suggestListings).toHaveBeenLastCalledWith("mongo", expect.any(AbortSignal));

    const books = within(within(list).getByRole("group", { name: "Livres" })).getAllByRole("option");
    expect(books).toHaveLength(4);
    expect(books[0]).toHaveTextContent("Ville cruelle");
    // Board Recherche-live: « 3 boutiques » under the title, « dès 2 000 F » on the right; one shop, no « dès ».
    expect(books[0]).toHaveTextContent("Mongo Beti · 3 boutiques");
    expect(books[0]).toHaveTextContent(/dès 2\s000 F/);
    expect(books[1]).toHaveTextContent("Mongo Beti · 1 boutique");
    expect(books[1]).not.toHaveTextContent("dès");
    expect(books[1]).toHaveTextContent(/6\s500 F/);
    expect(books[0]).toHaveAttribute("href", "/books/livre-0");
    const author = within(within(list).getByRole("group", { name: "Auteur" })).getByRole("option");
    expect(author).toHaveTextContent("Mongo Beti9 livres · 5 libraires");
    expect(author).toHaveAttribute("href", "/search?q=Mongo+Beti");
    expect(screen.queryByText("Recherches proches")).toBeNull();

    const all = within(panel).getByRole("link", { name: /Voir les 9 livres pour « mongo »/ });
    expect(all).toHaveAttribute("href", "/search?q=mongo");
    expect(all).toHaveTextContent("Entrée ↵");
    expect(within(panel).getByRole("status")).toHaveTextContent("9 livres pour « mongo »");

    // N is the results page's count: the API answers both from the same matches (search e2e).
    searchListings.mockResolvedValue({ query: "mongo", page: 1, pageSize: 24, total: 9, shops: 5, next: null, items, facets: null });
    render(withIntl(await SearchPage({ searchParams: Promise.resolve({ q: "mongo" }) })));
    expect(screen.getByText("9 livres · 5 boutiques")).toBeInTheDocument();
  });

  it("↓ ↓ Enter opens the second book; Escape closes the panel; Enter with no row opens the results", async () => {
    const user = userEvent.setup();
    location.pathname = "/stores";
    render(withIntl(<ReaderTopNav />));
    let { field } = await openPanel(user);
    await user.type(field, "mongo");
    await screen.findByRole("listbox");
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(field).toHaveFocus();
    expect(document.getElementById(field.getAttribute("aria-activedescendant")!)).toHaveAttribute("href", "/books/livre-1");
    await user.keyboard("{Enter}");
    expect(push).toHaveBeenCalledWith("/books/livre-1");
    await closed();

    // Escape: the panel goes and the focus is back where it was.
    ({ field } = await openPanel(user));
    await user.type(field, "mongo");
    await screen.findByRole("listbox");
    await user.keyboard("{Escape}");
    await closed();
    expect(barSearch()).toHaveFocus();

    ({ field } = await openPanel(user));
    await user.type(field, "mongo");
    await screen.findByRole("listbox");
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

  it("beside the list, the book pointed at shows its cover, the one kept with the site when the API has none", async () => {
    suggestListings.mockImplementation(async (q) => ({ ...suggestion(q), items: [items[0]!, { ...items[1]!, title: "Petit Pays" }] }));
    const user = userEvent.setup();
    render(withIntl(<ReaderTopNav />));
    const { panel, field } = await openPanel(user);
    await user.type(field, "mongo");
    await within(panel).findByRole("listbox");
    const shown = () => panel.querySelector<HTMLAnchorElement>("[data-slot=live-search-shown]")!;
    expect(shown()).toHaveAttribute("href", "/books/livre-0");
    expect(shown()).toHaveTextContent("Voir le livre →");
    await user.hover(within(panel).getByRole("option", { name: /Petit Pays/ }));
    expect(shown()).toHaveAttribute("href", "/books/livre-1");
    expect(shown().querySelector("img")).toHaveAttribute("src", "/hero-books/petit-pays.webp");
  });

  it("nothing found: the reader can ask the bookshops for the book, which closes the panel, or empty the field", async () => {
    suggestListings.mockImplementation(async (q) => ({ query: q, total: 0, items: [], authors: [] }));
    const user = userEvent.setup();
    render(withIntl(<ReaderTopNav />));
    const { panel, field } = await openPanel(user);
    await user.type(field, "zzz");
    // Said on screen, and once to a screen reader.
    expect(await within(panel).findByText("Aucun livre pour « zzz »", { selector: "p" })).toBeInTheDocument();
    expect(within(panel).getByRole("status")).toHaveTextContent("Aucun livre pour « zzz »");
    // The words under the message (the field's cross has the same name and does the same).
    await user.click(within(panel).getByText("Effacer la recherche"));
    expect(field).toHaveValue("");
    expect(field).toHaveFocus();
    await user.type(field, "zzz");
    const ask = await within(panel).findByRole("link", { name: "Demander ce livre aux libraires" });
    expect(ask).toHaveAttribute("href", "/requests");
    const stay = (event: Event) => event.preventDefault();
    document.addEventListener("click", stay);
    await user.click(ask);
    document.removeEventListener("click", stay);
    await closed();
  });

  it("« / » opens the panel from anywhere on the page, its field focused", async () => {
    render(withIntl(<ReaderTopNav />));
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.keyboard("/");
    const { field } = await openedPanel();
    expect(field).toHaveValue("");
  });

  it("a state's link to the search page opens the panel; any other address, a new tab or a page without the bar follow the link", async () => {
    const user = userEvent.setup();
    const followed: boolean[] = [];
    // Where the click ends when nothing holds it: on the document, after the app's own handlers.
    const stay = (event: Event) => {
      followed.push(true);
      event.preventDefault();
    };
    document.addEventListener("click", stay);
    const links = (
      <>
        <LinkOrSearch href="/search">Chercher un livre</LinkOrSearch>
        <LinkOrSearch href="/sell">Vendre un livre</LinkOrSearch>
      </>
    );
    const alone = render(withIntl(links));
    await user.click(screen.getByRole("link", { name: "Chercher un livre" }));
    expect(followed).toHaveLength(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    alone.unmount();

    render(withIntl(<><ReaderTopNav />{links}</>));
    const search = screen.getByRole("link", { name: "Chercher un livre" });
    const sell = screen.getByRole("link", { name: "Vendre un livre" });
    expect(search).toHaveAttribute("aria-haspopup", "dialog");
    expect(sell).not.toHaveAttribute("aria-haspopup");
    await user.click(sell);
    fireEvent.click(search, { ctrlKey: true });
    expect(followed).toHaveLength(3);
    expect(screen.queryByRole("dialog")).toBeNull();
    await openPanel(user, search);
    expect(followed).toHaveLength(3);
    document.removeEventListener("click", stay);
  });
});

describe("the hero's search at 1440 px", () => {
  beforeEach(() => setViewport(1440));

  it("the hero's search opens the same panel as the bar's", async () => {
    const user = userEvent.setup();
    render(withIntl(<><ReaderTopNav /><Hero /></>));
    const { panel, field } = await openPanel(user, screen.getByRole("link", { name: "Rechercher un livre" }));
    await user.type(field, "mongo");
    const list = await within(panel).findByRole("listbox", { name: "Résultats pour « mongo »" });
    expect(within(list).getAllByRole("option")).toHaveLength(5);
    expect(within(panel).getByRole("link", { name: /Voir les 9 livres pour « mongo »/ })).toBeInTheDocument();
    expect(field).toHaveAttribute("aria-controls", list.id);
    expect(field.closest("form")).toHaveAttribute("action", "/search");
  });
});

describe("the live search at 390 px", () => {
  beforeEach(() => setViewport(390));

  it("the tab bar's « Chercher » and the hero's field are triggers: each opens the drawer, field focused, results under it", async () => {
    const user = userEvent.setup();
    const view = render(withIntl(<><ReaderTopNav /><ReaderTabBar /></>));
    const icon = screen.getByRole("link", { name: "Chercher" });
    await user.click(icon);
    let drawer = await screen.findByRole("dialog", { name: "Rechercher" });
    let field = within(drawer).getByRole("combobox", { name: "Rechercher un livre, un auteur, un ISBN" });
    await waitFor(() => expect(field).toHaveFocus());
    // Before anything is typed: the searches to try (panel-shelf.test.tsx covers the shelves).
    expect(within(drawer).getByRole("list", { name: "Essayez" })).toBeInTheDocument();
    await user.type(field, "mongo");
    const list = await within(drawer).findByRole("listbox", { name: "Résultats pour « mongo »" });
    expect(within(list).getAllByRole("option")).toHaveLength(4);
    expect(within(drawer).getByRole("link", { name: "Voir les 9 livres" })).toHaveAttribute("href", "/search?q=mongo");
    expect(field.closest("form")).toHaveAttribute("action", "/search");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(icon).toHaveFocus());
    view.unmount();

    // The home's hero field: on a phone a trigger too, which links to /search without JavaScript.
    // It opens the page's one drawer, the bar's (mounted with it in the reader layout).
    render(withIntl(<><ReaderTopNav /><Hero /></>));
    const trigger = screen.getByRole("link", { name: "Rechercher un livre" });
    expect(trigger).toHaveAttribute("href", "/search");
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    await user.click(trigger);
    drawer = await screen.findByRole("dialog", { name: "Rechercher" });
    field = within(drawer).getByRole("combobox", { name: "Rechercher un livre, un auteur, un ISBN" });
    await waitFor(() => expect(field).toHaveFocus());
    await user.type(field, "mongo");
    expect(await within(drawer).findByRole("listbox", { name: "Résultats pour « mongo »" })).toBeInTheDocument();
  });

  it("the tab bar's « Chercher » opens the drawer on every page, /search included, never navigates; the phone's top bar has no second one", async () => {
    location.pathname = "/search";
    location.query = "q=mongo";
    const user = userEvent.setup();
    render(withIntl(<><ReaderTopNav /><ReaderTabBar /></>));
    const dock = screen.getByRole("navigation", { name: "Navigation mobile" });
    expect(screen.queryByRole("link", { name: "Rechercher" })).toBeNull();
    const entries = [within(dock).getByRole("link", { name: "Chercher" })];
    for (const entry of entries) {
      expect(entry).toHaveAttribute("href", "/search");
      expect(entry).toHaveAttribute("aria-haspopup", "dialog");
      // The click's default (following the link) is prevented: no navigation. And it stops
      // before the document, where the top loading bar listens (story 16-02): seen on its way
      // down only, its final state read once it is done.
      const clicks: Event[] = [];
      const down = (event: Event) => clicks.push(event);
      const up = vi.fn();
      document.addEventListener("click", down, true);
      document.addEventListener("click", up);
      await user.click(entry);
      document.removeEventListener("click", down, true);
      document.removeEventListener("click", up);
      expect(clicks.at(-1)?.defaultPrevented).toBe(true);
      expect(up).not.toHaveBeenCalled();
      expect(push).not.toHaveBeenCalled();
      // The open one (vaul keeps a closing drawer mounted for its exit animation).
      const drawer = await waitFor(() => screen.getAllByRole("dialog", { name: "Rechercher" }).find((d) => d.getAttribute("data-state") === "open")!);
      expect(drawer).toBeTruthy();
      const field = within(drawer).getByRole("combobox", { name: "Rechercher un livre, un auteur, un ISBN" });
      await waitFor(() => expect(field).toHaveFocus());
      // Opened on the page's query, its results under it.
      expect(field).toHaveValue("mongo");
      expect(await within(drawer).findByRole("listbox", { name: "Résultats pour « mongo »" })).toBeInTheDocument();
      await user.keyboard("{Escape}");
      await waitFor(() => expect(entry).toHaveFocus());
      await waitFor(() => expect(screen.queryAllByRole("dialog").filter((d) => d.getAttribute("data-state") === "open")).toHaveLength(0));
    }
    // The tab bar keeps the page's own tab current; the drawer is a dialog.
    expect(entries[0]).toHaveAttribute("aria-current", "page");
  });

  it("before typing, the drawer shows the last three searches, or three to try; one picked is kept and closes it", async () => {
    const user = userEvent.setup();
    location.pathname = "/stores";
    const stay = (event: Event) => event.preventDefault();
    const pick = async (link: HTMLElement) => {
      document.addEventListener("click", stay);
      await user.click(link);
      document.removeEventListener("click", stay);
      await waitFor(() => expect(screen.queryByRole("dialog")?.getAttribute("data-state") ?? "closed").toBe("closed"));
    };
    const view = render(withIntl(<><ReaderTopNav /><ReaderTabBar /></>));
    await user.click(screen.getByRole("link", { name: "Chercher" }));
    let drawer = await screen.findByRole("dialog", { name: "Rechercher" });
    const tries = within(within(drawer).getByRole("list", { name: "Essayez" })).getAllByRole("link");
    expect(tries.map((link) => link.textContent)).toEqual(["Littérature camerounaise", "Programme de 3e", "Prix Goncourt"]);
    expect(tries[0]).toHaveAttribute("href", "/search?q=Litt%C3%A9rature+camerounaise");
    await pick(tries[2]!);
    expect(readRecentSearches()).toEqual(["Prix Goncourt"]);
    view.unmount();

    for (const query of ["un", "deux", "Djaïli Amadou Amal"]) addRecentSearch(query);
    render(withIntl(<><ReaderTopNav /><ReaderTabBar /></>));
    await user.click(screen.getByRole("link", { name: "Chercher" }));
    drawer = await screen.findByRole("dialog", { name: "Rechercher" });
    expect(within(drawer).queryByRole("list", { name: "Essayez" })).toBeNull();
    const recent = within(within(drawer).getByRole("list", { name: "Récentes" })).getAllByRole("link");
    expect(recent.map((link) => link.textContent)).toEqual(["Djaïli Amadou Amal", "deux", "un"]);
    await pick(recent[2]!);
    expect(readRecentSearches()).toEqual(["un", "Djaïli Amadou Amal", "deux", "Prix Goncourt"]);
  });

  it("the idle page's floating bar (board Recherche-mobile) is a trigger for the drawer", async () => {
    location.pathname = "/search";
    const user = userEvent.setup();
    render(withIntl(<><ReaderTopNav /><SearchIdle /></>));
    const bar = document.querySelector<HTMLElement>("[data-slot=search-idle-bar]")!;
    expect(bar).toHaveClass("fixed", "glass-panel", "desktop:hidden");
    const trigger = within(bar).getByRole("link", { name: "Rechercher un livre, un auteur, un ISBN" });
    expect(trigger).toHaveTextContent("Titre, auteur, ISBN…");
    expect(trigger).toHaveAttribute("href", "/search");
    await user.click(trigger);
    const drawer = await screen.findByRole("dialog", { name: "Rechercher" });
    await waitFor(() => expect(within(drawer).getByRole("combobox")).toHaveFocus());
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
    // Opening a chip or a recent search keeps it too, first (« les 5 dernières recherches »).
    const stay = (event: Event) => event.preventDefault();
    document.addEventListener("click", stay);
    await userEvent.click(chips[0]!);
    expect(readRecentSearches()![0]).toBe("Programme de 3e");
    await userEvent.click(within(recent).getByRole("link", { name: /Le Monde s’effondre/ }));
    expect(readRecentSearches()!.slice(0, 2)).toEqual(["Le Monde s’effondre", "Programme de 3e"]);
    document.removeEventListener("click", stay);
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
  it("one search only: « Récentes » shows it alone", async () => {
    addRecentSearch("Oyono");
    render(withIntl(<SearchIdle />));
    const recent = await screen.findByRole("region", { name: "Récentes" });
    expect(within(recent).getAllByRole("link").map((row) => row.textContent)).toEqual(["Oyono↖"]);
    expect(readRecentSearches()).toEqual(["Oyono"]);
  });

  it("the home's chips are kept when opened", async () => {
    setViewport(1440);
    render(withIntl(<Hero />));
    const stay = (event: Event) => event.preventDefault();
    document.addEventListener("click", stay);
    await userEvent.click(screen.getByRole("link", { name: "Programme de 3e" }));
    document.removeEventListener("click", stay);
    expect(readRecentSearches()).toEqual(["Programme de 3e"]);
  });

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
    expect(answer.total).toBe(9);
    const request = fetch.mock.calls[0]![0];
    expect(request.url).toBe("http://api.test/v1/search/suggest?q=mongo");
    expect(request.signal.aborted).toBe(false);
    controller.abort();
    expect(request.signal.aborted).toBe(true);

    const failing = vi.fn(async () => new Response(JSON.stringify({ error: { code: "INVALID_QUERY" } }), { status: 400, headers: { "content-type": "application/json" } }));
    await expect(realSuggest("m", controller.signal, createApiClient("http://api.test", { fetch: failing as unknown as typeof globalThis.fetch }))).rejects.toThrow(/400/);

    // Not « no-store »: the browser may answer from the 30 s the API allows.
    expect(request.cache).not.toBe("no-store");
    const limited = vi.fn(async () => new Response(JSON.stringify({ error: { code: "TOO_MANY_REQUESTS" } }), { status: 429, headers: { "content-type": "application/json", "retry-after": "42" } }));
    const refused = await realSuggest("mongo", controller.signal, createApiClient("http://api.test", { fetch: limited as unknown as typeof globalThis.fetch })).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(SuggestError);
    expect(refused).toMatchObject({ status: 429, retryAfterS: 42 });
  });

  it("after a 429 the live search stays quiet until Retry-After (60 s at most), then asks again", async () => {
    let now = 1_000_000;
    const ask = vi.fn(async (q: string) => {
      if (q === "trop") throw new SuggestError(429, 20);
      return q;
    });
    const quiet = quietAfterRateLimit(ask, () => now);
    await expect(quiet("trop")).rejects.toMatchObject({ status: 429 });
    await expect(quiet("mongo")).rejects.toMatchObject({ status: 429 });
    now += 19_000;
    await expect(quiet("mongo")).rejects.toMatchObject({ status: 429 });
    expect(ask).toHaveBeenCalledOnce(); // nothing reached the network while quiet
    now += 1_000;
    await expect(quiet("mongo")).resolves.toBe("mongo");
    // A 500 does not quieten it; a 429 without (or with a huge) Retry-After waits 60 s.
    const flaky = quietAfterRateLimit(async () => Promise.reject(new SuggestError(429, 3600)), () => now);
    await expect(flaky()).rejects.toBeInstanceOf(SuggestError);
    const later = vi.fn(async () => "ok");
    const capped = quietAfterRateLimit(async (q: string) => (q === "x" ? Promise.reject(new SuggestError(429, 3600)) : later()), () => now);
    await expect(capped("x")).rejects.toBeInstanceOf(SuggestError);
    now += 60_000;
    await expect(capped("y")).resolves.toBe("ok");
  });
});

describe("the live search's source", () => {
  beforeEach(() => setViewport(1440));

  it("an answer of the per-copy shape (cached across the deploy, review P3-1) skips its rows, never crashes", async () => {
    const copy = { listingId: "copie-1", book: { slug: "ville-cruelle", title: "Ville cruelle", author: "Mongo Beti" }, priceXaf: 2000, photoUrl: null };
    suggestListings.mockImplementation(async (q) => ({ ...suggestion(q), items: [copy as unknown as (typeof items)[number], items[1]!] }));
    const user = userEvent.setup();
    render(withIntl(<ReaderTopNav />));
    const { field } = await openPanel(user);
    await user.type(field, "mongo");
    const list = await screen.findByRole("listbox");
    const books = within(within(list).getByRole("group", { name: "Livres" })).getAllByRole("option");
    expect(books).toHaveLength(1);
    expect(books[0]).toHaveTextContent("Le Pauvre Christ de Bomba");
    expect(books[0]).toHaveAttribute("href", "/books/livre-1");
  });

  it("offers no author row the search would refuse as a query, and the field takes no more than a query", async () => {
    suggestListings.mockImplementation(async (q) => ({ ...suggestion(q), authors: [{ name: "A".repeat(101), books: 1, shops: 1 }, { name: "Mongo Beti", books: 9, shops: 5 }] }));
    const user = userEvent.setup();
    render(withIntl(<ReaderTopNav />));
    const { field } = await openPanel(user);
    expect(field).toHaveAttribute("maxlength", "100");
    await user.type(field, "mongo");
    const list = await screen.findByRole("listbox");
    expect(within(within(list).getByRole("group", { name: "Auteur" })).getAllByRole("option").map((o) => o.textContent)).toEqual(["Mongo Beti9 livres · 5 libraires"]);
  });
});
