import type { BookCard, DiscoverBook, HomeData, SearchItem } from "@binah/openapi-client";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { existsSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
import messages from "../messages/fr.json";

const getHome = vi.fn<(lang: string) => Promise<HomeData>>();
vi.mock("@/lib/home", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/home")>()),
  getHome: (lang: string) => getHome(lang),
}));
/** The home's other calls: the shelves, a book's offers, a shop's books. A test says what each answers (`serve`). */
const apiGet = vi.fn<(path: string, options: { params: { path?: { slug: string }; query?: { store?: string } } }) => Promise<unknown>>();
vi.mock("@/lib/api", () => ({ api: { GET: (path: string, options: never) => apiGet(path, options) } }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

// The signed-out home (story 11-07 moved it out of the page, which now branches on the session).
const { PublicHome: HomePage } = await import("@/components/home/public-home");
const { HERO_BOOKS } = await import("@/components/home/hero-books");
const { readRecentSearches } = await import("@/lib/recent-searches");

const STORES = [
  { slug: "page-237", name: "Page 237", district: "Bastos" },
  { slug: "kiosque-mokolo", name: "Kiosque Mokolo", district: "Mokolo" },
] as const;

/** `count` copies in stock, one per book, the newest first; every third one used, with a photo. */
function copies(count: number): SearchItem[] {
  return Array.from({ length: count }, (_, index) => {
    const used = index % 3 === 1;
    return {
      listingId: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      book: { slug: `livre-${index}`, title: `Livre fictif ${index}`, author: `Auteur ${index}` },
      store: STORES[index % STORES.length]!,
      condition: used ? "GOOD" : "NEW",
      photoUrl: used ? `/seed/listings/photo-${index}.webp` : null,
      photoIsCover: false,
      priceXaf: 2000 + index * 100,
    };
  });
}

/** The arrivals' card of a copy's book (story 04-10: one card per book). */
const card = (item: SearchItem): BookCard => ({
  ...item.book,
  photoUrl: item.photoUrl,
  photoIsCover: false,
  shopsCount: 1,
  minPriceXaf: item.priceXaf,
  matchedAlias: null,
  titleLanguage: null,
  languages: ["fr"],
});

function home({ count = 6, stores = true }: { count?: number; stores?: boolean } = {}): HomeData {
  const items = copies(count);
  return {
    shelf: items.slice(0, 6).map((item) => item.book),
    arrivals: { thisWeek: true, items: items.map(card) },
    example: null,
    stores: stores ? STORES.map((store, index) => ({ ...store, inStock: index === 0 ? 14 : 1 })) : [],
  };
}

/** A book of the shelves, with its real cover unless said otherwise. */
const shelved = (slug: string, { shops = 1, price = 3000, covered = true } = {}): DiscoverBook => ({
  slug,
  title: `Titre ${slug}`,
  author: `Auteur ${slug}`,
  photoUrl: covered ? `/covers/${slug}.webp` : null,
  photoIsCover: covered,
  shopsCount: shops,
  minPriceXaf: price,
  matchedAlias: null,
  titleLanguage: null,
  languages: ["fr"],
  badge: null,
});

/** « compare » is the book three shops sell; what its cheapest copy saves pays for a novel. */
const SHELVES = () => ({
  popular: [shelved("compare", { shops: 3, price: 2000 }), ...Array.from({ length: 6 }, (_, index) => shelved(`a-${index}`, { price: 2500 }))],
  rayons: [
    { rayon: "ROMANS" as const, books: Array.from({ length: 4 }, (_, index) => shelved(`roman-${index}`)) },
    { rayon: "SCOLAIRE" as const, books: Array.from({ length: 3 }, (_, index) => shelved(`scolaire-${index}`)) },
  ],
});

const offer = (index: number, priceXaf: number) => ({
  listingId: `offer-${index}`,
  store: { slug: `shop-${index}`, name: `Shop ${index}`, district: "Akwa" },
  condition: "GOOD",
  language: "fr",
  priceXaf,
});
const OFFERS = [offer(1, 5000), offer(2, 2000), offer(3, 3500)];

const WINDOWS: Record<string, DiscoverBook[]> = {
  "page-237": [shelved("vitrine-1", { price: 4000 }), shelved("vitrine-2"), shelved("vitrine-3")],
  "kiosque-mokolo": [shelved("kiosque-1", { price: 1500, covered: false })],
};

/** What the API answers; a part left out is a failed call. */
function serve({ shelves, offers, windows }: { shelves?: unknown; offers?: ReturnType<typeof offer>[]; windows?: Record<string, DiscoverBook[]> }) {
  apiGet.mockImplementation(async (path, { params }) => {
    const books = windows?.[params.query?.store ?? ""];
    const data = path === "/v1/discover" ? shelves : path === "/v1/books/{slug}" ? offers && { offers } : books && { items: books };
    return { data, response: new Response(null, { status: data ? 200 : 500 }) };
  });
}

function renderPage() {
  return render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <HomePage />
    </NextIntlClientProvider>,
  );
}

/** The page once its data has arrived: no placeholder left. */
async function renderHome() {
  const view = await act(async () => renderPage());
  await waitFor(() => expect(screen.queryAllByText("Chargement…")).toHaveLength(0));
  return view;
}

const shelfList = () => screen.getByRole("list", { name: "L’étagère : des livres à chercher" });
const hero = () => screen.getByRole("heading", { level: 1 }).closest("section")!;
/** The hero shelf's books that open something, in the page's order. */
const spines = () => [...hero().querySelectorAll<HTMLAnchorElement>("[data-slot=shelf-spine]")];
const searchOf = (title: string) => `/search?${new URLSearchParams({ q: title })}`;
const sectionTitles = () => screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent!.replace(/\s+/g, " "));
const picksList = (shelf: string) => screen.getByRole("list", { name: `Livres : ${shelf}` });
const linksOf = (element: HTMLElement) => within(element).getAllByRole("link").map((link) => link.getAttribute("href"));
const shopsSection = () => screen.getByRole("heading", { name: "Des librairies près de chez vous" }).closest("section")!;
const SELLER = "Vous vendez des livres ? Ouvrez votre boutique.";
const MONEY = "Votre argent attend que le livre soit entre vos mains";

describe("/ (public home)", () => {
  beforeEach(() => {
    getHome.mockReset();
    apiGet.mockReset();
    serve({});
    refresh.mockClear();
    window.localStorage.clear();
  });

  it("shows only what helps to buy, in order: books, the price comparison, the money that waits, the shops, one line for sellers", async () => {
    getHome.mockResolvedValue(home());
    serve({ shelves: SHELVES(), offers: OFFERS, windows: WINDOWS });
    await renderHome();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Les livres de vos libraires, sur une seule étagère.");
    expect(sectionTitles()).toEqual(["De quoi lire ce soir", "Pour 5 000 F, un livre ou deux", MONEY, "Des librairies près de chez vous", SELLER]);
    const sellerLine = screen.getByRole("heading", { name: SELLER }).parentElement!.parentElement!;
    expect(within(sellerLine).getByRole("link", { name: "Ouvrir ma boutique" })).toHaveAttribute("href", "/sell");
    expect(screen.getByText("Exemple de code : 4 7 1 9")).toBeInTheDocument();
  });

  it("story 15-14, criteria 1 and 11: the home is asked in the page's language", async () => {
    getHome.mockResolvedValue(home());
    await act(async () => render(<NextIntlClientProvider locale="en" messages={english}><HomePage lang="en" /></NextIntlClientProvider>));
    expect(getHome).toHaveBeenLastCalledWith("en");
    await renderHome();
    expect(getHome).toHaveBeenLastCalledWith("fr");
  });

  it("in English, no French word is left on the home (criterion 1, review 12-01 round 2)", async () => {
    getHome.mockResolvedValue(home());
    serve({ shelves: SHELVES(), offers: OFFERS, windows: WINDOWS });
    const { container } = await act(async () =>
      render(
        <NextIntlClientProvider locale="en" messages={english}>
          <HomePage />
        </NextIntlClientProvider>,
      ),
    );
    await waitFor(() => expect(screen.queryAllByText("Loading…")).toHaveLength(0));
    expect(screen.getByRole("heading", { name: /one book or two$/ })).toBeInTheDocument();
    // The fixtures' titles, authors, shops and districts carry no accent (« Livre fictif » is data,
    // so `livre` is not looked for): any accented letter, French quote or French word below comes
    // from the page's own words — the book cards' `search.card` too, though `search` is pending.
    const labels = Array.from(container.querySelectorAll("[aria-label],[alt],[placeholder],[title]"))
      .flatMap((el) => ["aria-label", "alt", "placeholder", "title"].map((name) => el.getAttribute(name) ?? ""));
    // The hero's shelf names real authors (Bâ, Oyônô): proper names, not the page's words.
    const words = HERO_BOOKS.reduce((text, { author }) => text.replaceAll(author, " "), [container.textContent ?? "", ...labels].join(" "));
    expect(words.match(/\S*[éèêàâçôûùîï«»]\S*/gi) ?? []).toEqual([]);
    expect(words).not.toMatch(/\b(librairies?|libraires?|boutiques?|chercher|vendre|dès|exemplaires?)\b/i);
  });

  it("hero search and chips link to search", async () => {
    getHome.mockResolvedValue(home());
    await renderHome();

    // The hero's own search, which the bar's waits for (epic 01), in a <search> landmark. It only opens
    // the search panel (live-search.test.tsx); without JavaScript it is the link to the search page.
    const search = hero().querySelector("search > [data-hero-search]")!;
    const trigger = within(search as HTMLElement).getByRole("link", { name: "Rechercher un livre" });
    expect(trigger).toHaveAttribute("href", "/search");
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    expect(trigger).toHaveTextContent("Titre, auteur, ISBN, éditeur…");
    expect(trigger).toHaveTextContent("Rechercher");

    const nav = screen.getByRole("navigation", { name: "Suggestions de recherche" });
    const chips = within(nav).getAllByRole("link");
    expect(chips.map((chip) => chip.textContent)).toEqual(["Littérature camerounaise", "Programme de 3e", "Développement personnel", "BD & mangas"]);
    for (const chip of chips) expect(chip.getAttribute("href")).toMatch(/^\/search\?q=.+/);
    expect(chips[1]).toHaveAttribute("href", "/search?q=Programme+de+3e");
    // A phone keeps the first two, on one line.
    expect(chips.map((chip) => chip.className.split(/\s+/).includes("hidden"))).toEqual([false, false, true, true]);
    // Nothing around them clips the focus ring (review P3-8).
    expect(nav.closest("[data-slot=scroll-area], [data-slot=carousel-viewport]")).toBeNull();
  });

  it("shelf spine by keyboard", async () => {
    getHome.mockResolvedValue(home());
    await renderHome();
    const links = within(shelfList()).getAllByRole("link");
    // One per chosen book, each named by its title and opening the search for it; the other books are drawing.
    // One book more in the DOM: the one that leans on a phone stands upright on a computer.
    expect(links).toHaveLength(HERO_BOOKS.length + 1);
    const titles = links.map((link) => link.textContent!);
    expect([...new Set(titles)].sort()).toEqual(HERO_BOOKS.map((book) => book.fr.title).sort());
    for (const link of links) expect(link).toHaveAttribute("href", searchOf(link.textContent!));
    for (const plain of shelfList().querySelectorAll("[data-slot=shelf-plain]")) expect(plain).toHaveAttribute("aria-hidden", "true");
    // CSS shows one of its two copies at each width (a hidden one is out of the accessibility tree): one link, never two.
    const twice = titles.find((title, index) => titles.indexOf(title) !== index)!;
    const places = links.filter((link) => link.textContent === twice).map((link) => link.closest("li")!);
    expect(places).toHaveLength(2);
    expect(places.filter((place) => place.classList.contains("desktop:hidden"))).toHaveLength(1);
    expect(places.filter((place) => place.classList.contains("hidden") && place.classList.contains("desktop:flex"))).toHaveLength(1);

    // Tab from the last chip reaches the first book, then the next (the card is not a second stop).
    const chips = within(screen.getByRole("navigation", { name: "Suggestions de recherche" })).getAllByRole("link");
    chips.at(-1)!.focus();
    await userEvent.tab();
    expect(links[0]).toHaveFocus();
    expect(links[0]).toHaveAccessibleName(HERO_BOOKS[0]!.fr.title);
    await userEvent.tab();
    expect(links[1]).toHaveFocus();

    // Focus brings the book out, and its card with it; the glide only exists without reduced motion.
    expect(links[1]!.className).toContain("focus-visible:translate-y-[-32px]");
    expect(links[1]!.className).toContain("motion-safe:transition-transform");
    expect(links[1]!.closest("li")!.querySelector("[data-slot=shelf-card]")!.className).toContain("group-has-focus-visible:opacity-100");
    // Its focus is an outline, not a ring: the ring is the spine's own border. (The real lift
    // and focus are checked by computed style in the browser, cdt; jsdom has no CSS.)
    expect(links[1]!.className).toContain("focus-visible:outline-solid");
    expect(links[1]!.className).toContain("focus-visible:outline-accent");
    expect(links[1]!.className).not.toContain("focus-visible:ring");
  });

  it("a book's card can be pointed at and clicked: its cover, title, author, and the same search", async () => {
    getHome.mockResolvedValue(home());
    await renderHome();
    const { author, fr } = HERO_BOOKS[0]!;
    const place = spines()[0]!.closest("li")!;
    const card = place.querySelector<HTMLAnchorElement>("[data-slot=shelf-card]")!;
    expect(card).toHaveAttribute("href", searchOf(fr.title));
    // A second target for the mouse only.
    expect(card).toHaveAttribute("aria-hidden", "true");
    expect(card).toHaveAttribute("tabindex", "-1");
    expect(card.querySelector("img")).toHaveAttribute("src", `/hero-books/${fr.cover}.webp`);
    for (const words of [fr.title, author, "Chercher ce livre →"]) expect(card).toHaveTextContent(words);
    // It stays while the mouse goes to it: the gap is the card's, and it leaves after a moment.
    expect(card.className).toContain("group-hover:visible");
    expect(card.className).toContain("delay-150");
    expect(card.className).toContain("after:top-full");
    const stay = (event: Event) => event.preventDefault();
    document.addEventListener("click", stay);
    await userEvent.click(card);
    document.removeEventListener("click", stay);
    expect(readRecentSearches()).toEqual([fr.title]);
  });

  it("every book on the hero's shelf has its two covers with the site, and the English home shows the English editions", async () => {
    for (const { fr, en } of HERO_BOOKS)
      for (const { cover } of [fr, en]) expect(existsSync(path.resolve(__dirname, `../public/hero-books/${cover}.webp`)), cover).toBe(true);
    getHome.mockResolvedValue(home());
    await act(async () =>
      render(
        <NextIntlClientProvider locale="en" messages={english}>
          <HomePage />
        </NextIntlClientProvider>,
      ),
    );
    // One of them is drawn twice: standing on a computer, leaning on a phone (« shelf spine by keyboard »).
    expect([...new Set(spines().map((spine) => spine.textContent))].sort()).toEqual(HERO_BOOKS.map((book) => book.en.title).sort());
  });

  describe("the books to read", () => {
    it("one shelf per wish, a rayon from four books; one link a book, and the compared one not twice in a row", async () => {
      getHome.mockResolvedValue(home({ count: 5 }));
      serve({ shelves: SHELVES(), offers: OFFERS, windows: WINDOWS });
      await renderHome();
      const romans = messages.search.filters.rayonChips.ROMANS;
      const tabs = within(screen.getByRole("tablist", { name: "Choisir une étagère" })).getAllByRole("tab");
      expect(tabs.map((tab) => tab.textContent)).toEqual(["Les plus demandés", "Nouveautés", romans]);
      const popular = picksList("Les plus demandés");
      expect(linksOf(popular)).toEqual([0, 1, 2, 3, 4, 5].map((index) => `/books/a-${index}`));
      // The link says all of it: what the cover and the price sticker draw is not read twice.
      expect(within(popular).getAllByRole("link")[0]).toHaveAccessibleName(/^Titre a-0, Auteur a-0, 2\s500\sF$/);

      await userEvent.click(screen.getByRole("tab", { name: "Nouveautés" }));
      const newest = linksOf(picksList("Nouveautés"));
      expect(newest).toHaveLength(5);
      expect(newest).toEqual(expect.arrayContaining([0, 1, 2, 3, 4].map((index) => `/books/livre-${index}`)));
      expect(screen.getByRole("link", { name: "Tout le catalogue →" })).toHaveAttribute("href", "/search");
      await userEvent.click(screen.getByRole("tab", { name: romans }));
      expect(screen.getByRole("link", { name: `Tout le rayon ${romans} →` })).toHaveAttribute("href", "/search?rayon=ROMANS");
    });

    it.each([1, 3])("a young catalogue of %i book(s): one shelf, no tabs, all of them", async (count) => {
      getHome.mockResolvedValue(home({ count }));
      serve({ shelves: { popular: [], rayons: [] } });
      await renderHome();
      expect(screen.queryByRole("tablist", { name: "Choisir une étagère" })).toBeNull();
      expect(within(picksList("Nouveautés")).getAllByRole("link")).toHaveLength(count);
    });

    it("the shelves down: the newest copies stand alone", async () => {
      getHome.mockResolvedValue(home({ count: 4 }));
      await renderHome();
      expect(within(picksList("Nouveautés")).getAllByRole("link")).toHaveLength(4);
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("no copy in stock and no shop: the invitation to bookshops, no empty box", async () => {
      getHome.mockResolvedValue(home({ count: 0, stores: false }));
      serve({ shelves: { popular: [], rayons: [] } });
      const { container } = await renderHome();
      expect(screen.getByRole("heading", { name: "Les premiers livres arrivent bientôt." })).toBeInTheDocument();
      // The empty shelf's action, and the sellers' line.
      expect(screen.getAllByRole("link", { name: "Ouvrir ma boutique" })).toHaveLength(2);
      expect(screen.queryByRole("heading", { name: "Des librairies près de chez vous" })).toBeNull();
      expect(screen.getByRole("heading", { name: SELLER })).toBeInTheDocument();
      // The hero's shelf does not depend on the stock.
      expect(spines()).toHaveLength(HERO_BOOKS.length + 1);
      expect(container.querySelector("[data-slot=placeholder]")).toBeNull();
      // (The bookmarks' list fills from the page's `main`, which this render has not: home-blocks.test.tsx.)
      for (const list of screen.getAllByRole("list").filter((element) => !element.closest("[data-slot=home-blocks]")))
        expect(within(list).queryAllByRole("listitem", { hidden: true }).length).toBeGreaterThan(0);
    });
  });

  describe("the price comparison", () => {
    it("the dearest copy, or the cheapest and another book the difference pays for", async () => {
      getHome.mockResolvedValue(home());
      serve({ shelves: SHELVES(), offers: OFFERS });
      await renderHome();
      const section = screen.getByRole("heading", { name: /un livre ou deux$/ }).closest("section")!;
      expect(within(section).getByRole("link", { name: /^Titre compare, Auteur compare, 5\s000\sF, Shop 1, / })).toHaveAttribute("href", "/books/compare?listing=offer-1");
      expect(within(section).getByRole("link", { name: /^Titre compare, Auteur compare, 2\s000\sF, Shop 2, / })).toHaveAttribute("href", "/books/compare?listing=offer-2");
      // 3 000 F kept: a book of the shelves at 3 000 F at most.
      expect(within(section).getByRole("link", { name: /^Titre roman-0, Auteur roman-0, 3\s000\sF/ })).toHaveAttribute("href", "/books/roman-0");
      expect(within(section).getByRole("link", { name: "Comparer les 3 offres →" })).toHaveAttribute("href", "/books/compare");
    });

    it.each([
      ["two shops only", { shelves: SHELVES(), offers: OFFERS.slice(0, 2) }],
      ["a book whose offers cannot be read", { shelves: SHELVES() }],
      ["the shelves down", { offers: OFFERS }],
    ])("%s: the section is left out, nothing in its place", async (_, answers) => {
      getHome.mockResolvedValue(home());
      serve(answers);
      await renderHome();
      expect(screen.queryByRole("heading", { name: /un livre ou deux$/ })).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
    });
  });

  describe("the shops", () => {
    it("one name per shop; the chosen one's window shows its books at its prices, its door leads in", async () => {
      getHome.mockResolvedValue(home());
      serve({ shelves: SHELVES(), windows: WINDOWS });
      await renderHome();
      const shops = shopsSection();
      const names = within(shops).getByRole("tablist", { name: "Choisir une librairie" });
      expect(within(names).getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Page 237Bastos", "Kiosque MokoloMokolo"]);
      for (const link of within(shops).getAllByRole("link", { name: "Toutes les boutiques →" })) expect(link).toHaveAttribute("href", "/stores");

      // Two drawings of the same shop, one per width: CSS shows one.
      const doors = () => within(shops).getAllByRole("link", { name: /^Entrer chez / });
      expect(doors()[0]).toHaveAccessibleName("Entrer chez Page 237, Bastos");
      for (const door of doors()) expect(door).toHaveAttribute("href", "/stores/page-237");
      const shopWindow = () => within(shops).getAllByRole("list", { name: /^En vitrine chez / })[0]!;
      expect(linksOf(shopWindow())).toEqual(["/books/vitrine-1", "/books/vitrine-2", "/books/vitrine-3"]);
      expect(within(shopWindow()).getAllByRole("link")[0]).toHaveAccessibleName(/^Titre vitrine-1, Auteur vitrine-1, 4\s000\sF$/);

      await userEvent.click(within(shops).getByRole("tab", { name: /Kiosque Mokolo/ }));
      expect(shopWindow()).toHaveAccessibleName("En vitrine chez Kiosque Mokolo");
      expect(linksOf(shopWindow())).toEqual(["/books/kiosque-1"]);
      for (const door of doors()) expect(door).toHaveAttribute("href", "/stores/kiosque-mokolo");
    });

    it("a shop whose books cannot be read keeps its place, with its count", async () => {
      getHome.mockResolvedValue(home());
      await renderHome();
      const shops = shopsSection();
      expect(within(shops).queryByRole("list", { name: /^En vitrine chez / })).toBeNull();
      expect(within(shops).getAllByText("14 livres").length).toBeGreaterThan(0);
      expect(within(shops).getAllByRole("link", { name: /^Entrer chez Page 237/ }).length).toBeGreaterThan(0);
    });
  });

  it("the API down: the hero and the money stay, an error takes each data section's place, and it retries", async () => {
    const failure = new Error("GET /v1/home failed with status 500");
    getHome.mockRejectedValue(failure);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = await renderHome();
    // The failure is logged on the server, not swallowed.
    expect(logged).toHaveBeenCalledWith(expect.stringContaining("/v1/home"), failure);
    logged.mockRestore();
    expect(screen.getByRole("link", { name: "Rechercher un livre" })).toBeInTheDocument();
    expect(spines()).toHaveLength(HERO_BOOKS.length + 1);
    // The books and the shops show the error state in their place: no blank box.
    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(2);
    for (const alert of alerts) expect(alert).toHaveTextContent("Quelque chose a coincé de notre côté.");
    // Every section is named by a title that exists.
    for (const section of container.querySelectorAll("section[aria-labelledby]")) {
      const id = section.getAttribute("aria-labelledby")!;
      expect(container.querySelector(`#${id}`), id).not.toBeNull();
    }
    await userEvent.click(screen.getAllByRole("button", { name: "Réessayer" })[0]!);
    expect(refresh).toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: MONEY })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: SELLER })).toBeInTheDocument();
  });

  it("while the data loads: a placeholder for the books and for the shops, the rest already there", async () => {
    getHome.mockReturnValue(new Promise<HomeData>(() => {}));
    apiGet.mockReturnValue(new Promise(() => {}));
    const { container } = renderPage();
    // The books and the shops: the hero waits for nothing, the comparison holds no place.
    expect(await screen.findAllByText("Chargement…")).toHaveLength(2);
    expect(spines()).toHaveLength(HERO_BOOKS.length + 1);
    // Every loading status says so (the hero's live search keeps its own, empty until an answer).
    const statuses = screen.getAllByRole("status").filter((status) => status.dataset.slot !== "live-search-status");
    expect(statuses).toHaveLength(2);
    for (const status of statuses) expect(status).toHaveTextContent("Chargement…");
    expect(container.querySelectorAll("[data-slot=placeholder]").length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: MONEY })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: SELLER })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  describe("the hero fills the screen and answers the mouse, never moving with reduced motion", () => {
    function pointer(target: Element, type: string, pointerType: string) {
      const event = new MouseEvent(type, { bubbles: true, clientX: 0, clientY: 200 });
      Object.defineProperty(event, "pointerType", { value: pointerType });
      target.dispatchEvent(event);
    }
    const places = () => [...hero().querySelectorAll<HTMLElement>("[data-place]")];
    /** The hand runs on the next frame: run it at once. */
    const runFrames = () =>
      vi.spyOn(window, "requestAnimationFrame").mockImplementation((step) => {
        step(0);
        return 1;
      });

    it("every animation and glide in the hero sits behind motion-safe, the books standing up in turn", async () => {
      getHome.mockResolvedValue(home());
      await renderHome();
      const classes = [hero(), ...hero().querySelectorAll("*")].flatMap((element) => (element.getAttribute("class") ?? "").split(/\s+/));
      // (The shared button's colour transition and 1 px press are not the hero's movements.)
      const motions = classes.filter((name) => /animate-|transition-(transform|shadow|opacity\b|\[translate\])/.test(name));
      expect(motions.length).toBeGreaterThan(0);
      for (const name of motions) expect(name.startsWith("motion-safe:"), name).toBe(true);
      // The card's fade is instant there.
      for (const card of hero().querySelectorAll("[data-slot=shelf-card]")) expect(card.className).toContain("motion-reduce:duration-0");
      expect(places()[0]).toHaveClass("motion-safe:animate-bs-shelve");
      expect(places().slice(0, 3).map((place) => place.style.animationDelay)).toEqual(["0ms", "45ms", "90ms"]);
    });

    it("on every screen it fills the height left under the top bar, over a drawn wall that says nothing; a pointed book comes in front", async () => {
      getHome.mockResolvedValue(home());
      await renderHome();
      // `data-slot="home-hero"`: the reader shell drops its top gutter for it (`heroRoom`).
      expect(hero()).toHaveAttribute("data-slot", "home-hero");
      expect(hero()).toHaveClass("h-[calc(100svh-60px)]", "desktop:h-[calc(100svh-70px)]", "min-h-[560px]");
      const wall = hero().querySelector("[data-slot=hero-wall]")!;
      expect(wall).toHaveAttribute("aria-hidden", "true");
      expect(wall.textContent).toBe("");
      expect(wall).toHaveClass("pointer-events-none", "hidden", "desktop:block");
      // The words stand in front of the shelf; the line is drawn from edge to edge.
      expect(screen.getByRole("heading", { level: 1 }).parentElement).toHaveClass("relative", "z-10", "*:pointer-events-auto");
      expect(hero().querySelector("[data-slot=shelf-room]")).toHaveClass("border-b-[1.5px]", "border-ink");
      // (The leaning book is a phone's: no mouse comes there.)
      for (const place of places().filter((place) => !place.classList.contains("desktop:hidden"))) expect(place).toHaveClass("hover:z-20", "focus-within:z-20");
    });

    it("the books and the wall follow the mouse, not a finger, and let go when it leaves", async () => {
      runFrames();
      getHome.mockResolvedValue(home());
      await renderHome();
      pointer(hero(), "pointermove", "touch");
      expect(hero().style.getPropertyValue("--light")).toBe("");
      expect(places()[0]!.style.getPropertyValue("--lift")).toBe("");
      pointer(hero(), "pointermove", "mouse");
      expect(hero().style.getPropertyValue("--light")).toBe("1");
      expect(hero().style.getPropertyValue("--light-y")).toBe("200px");
      expect(places()[0]!.style.getPropertyValue("--lift")).toBe("-32.0px");
      expect(places()[0]!.style.getPropertyValue("--near")).toBe("1.00");
      pointer(hero(), "pointerleave", "mouse");
      expect(hero().style.getPropertyValue("--light")).toBe("");
      for (const place of places()) expect(place.style.getPropertyValue("--lift")).toBe("");
    });

    it("with reduced motion nothing follows the pointer", async () => {
      const original = window.matchMedia;
      window.matchMedia = ((query: string) => ({ ...original(query), matches: query.includes("reduce") })) as typeof window.matchMedia;
      try {
        runFrames();
        getHome.mockResolvedValue(home());
        await renderHome();
        pointer(hero(), "pointermove", "mouse");
        expect(hero().style.getPropertyValue("--light")).toBe("");
        for (const place of places()) expect(place.style.getPropertyValue("--lift")).toBe("");
      } finally {
        window.matchMedia = original;
      }
    });

    it("a card that would leave the screen is pulled back whole, clear of the edges and the top", async () => {
      getHome.mockResolvedValue(home());
      await renderHome();
      const spine = spines()[0]!;
      const place = spine.closest("li")!;
      const card = place.querySelector<HTMLElement>("[data-slot=shelf-card]")!;
      vi.spyOn(place, "getBoundingClientRect").mockReturnValue({ left: 1300, top: 20 } as DOMRect);
      Object.defineProperties(card, { offsetLeft: { value: 0 }, offsetTop: { value: -150 }, offsetWidth: { value: 300 } });
      vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(1440);
      act(() => spine.focus());
      // 1440 - 12 - 300 = 1128 at most on the right; 12 px at least from the top.
      expect(card.style.getPropertyValue("--card-x")).toBe("-172px");
      expect(card.style.getPropertyValue("--card-y")).toBe("142px");
    });
  });
});

