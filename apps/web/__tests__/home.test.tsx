import type { BookCard, HomeData, SearchItem } from "@binah/openapi-client";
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
vi.mock("@/lib/api", () => ({ api: {} }));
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

/** The arrivals' card of a copy's book (story 04-10: one card per book): every other one at two shops. */
const card = (item: SearchItem, index: number): BookCard => ({
  ...item.book,
  photoUrl: item.photoUrl,
  photoIsCover: false,
  shopsCount: 1 + (index % 2),
  minPriceXaf: item.priceXaf,
  matchedAlias: null, titleLanguage: null,
  languages: ["fr"],
});

function home({ count = 12, thisWeek = true, example = true, stores = true }: { count?: number; thisWeek?: boolean; example?: boolean; stores?: boolean } = {}): HomeData {
  const items = copies(count);
  return {
    shelf: items.slice(0, 6).map((item) => item.book),
    arrivals: { thisWeek, items: items.map(card) },
    example: example ? (items.find((item) => item.condition !== "NEW") ?? null) : null,
    stores: stores
      ? [
          { slug: "page-237", name: "Page 237", district: "Bastos", inStock: 14 },
          { slug: "kiosque-mokolo", name: "Kiosque Mokolo", district: "Mokolo", inStock: 3 },
        ]
      : [],
  };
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
const railList = () => screen.getByRole("list", { name: "Livres arrivés sur les étagères" });
const shopsSection = () => screen.getByRole("heading", { name: "Les libraires" }).closest("section")!;

const sectionTitles = () => screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);

describe("/ (public home)", () => {
  beforeEach(() => {
    getHome.mockReset();
    refresh.mockClear();
    window.localStorage.clear();
  });

  it("sections in the boards' order from the API", async () => {
    getHome.mockResolvedValue(home({ count: 6 }));
    await renderHome();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Les livres de vos libraires, sur une seule étagère.");
    expect(screen.getByText("Neufs ou d’occasion, au Cameroun. Vous voyez l’exemplaire que vous recevrez, et son prix, avant de commander.")).toBeInTheDocument();
    expect(sectionTitles()).toEqual([
      "Fraîchement posés sur les étagères",
      "Vous voyez l’exemplaire, pas seulement le titre.",
      "Commander, sans envoyer dix messages",
      "Les libraires",
      "Bientôt : les libraires en vidéo, les sorties, la carte.",
      "Ouvrez votre boutique en une après-midi.",
    ]);

    // Every book, its shops and lowest price come from the API's data: one book card each (story 04-10).
    const rail = screen.getByRole("list", { name: "Livres arrivés sur les étagères" });
    const cards = within(rail).getAllByRole("link");
    expect(cards).toHaveLength(6);
    expect(cards[0]).toHaveAttribute("href", "/books/livre-0");
    expect(cards[0]).toHaveTextContent("Livre fictif 0");
    expect(cards[0]!.querySelector("[data-slot=book-offers]")!.textContent!.replace(/\s+/g, " ")).toBe("1 boutique · 2 000 F");
    expect(cards[1]!.querySelector("[data-slot=book-offers]")!.textContent!.replace(/\s+/g, " ")).toBe("2 boutiques · dès 2 100 F");
    expect(cards[0]).not.toHaveTextContent("Page 237");

    const shops = screen.getByRole("heading", { name: "Les libraires" }).closest("section")!;
    // Each shop opens its page (story 03-05).
    expect(within(shops).getByText("Page 237").closest("a")).toHaveAttribute("href", "/stores/page-237");
    // Its links: « Toutes les boutiques → », each shop, and the tile ending the row (« Ouvrir ma boutique » → /sell).
    const shopLinks = within(shops).queryAllByRole("link").map((link) => link.getAttribute("href"));
    expect(shopLinks[0]).toBe("/stores");
    expect(shopLinks.at(-1)).toBe("/sell");
    expect(shopLinks.slice(1, -1).every((href) => href!.startsWith("/stores/"))).toBe(true);
    expect(within(shops).getByText("14 livres")).toBeInTheDocument();
    expect(within(shops).getByText("Bastos")).toBeInTheDocument();
    expect(within(shops).getByRole("link", { name: "Toutes les boutiques →" })).toHaveAttribute("href", "/stores");
    expect(within(shops).queryByText(/Suivre/)).toBeNull();

    // The example: a real used copy, its condition, photo line, shop and price.
    const principle = screen.getByRole("heading", { name: /Vous voyez l’exemplaire/ }).closest("section")!;
    expect(within(principle).getByText("Bon état")).toBeInTheDocument();
    expect(within(principle).getByText("Les photos")).toBeInTheDocument();
    expect(within(principle).getByText("Kiosque Mokolo")).toBeInTheDocument();
    expect(within(principle).getByRole("link", { name: "Voir ce livre" })).toHaveAttribute(
      "href",
      "/books/livre-1?listing=00000000-0000-4000-8000-000000000001",
    );

    // No delivery fee is written: no rule backs an amount.
    expect(screen.getByText("Livraison")).toBeInTheDocument();
    expect(screen.queryByText(/Livraison ·/)).toBeNull();

    expect(screen.getByText("Phase 2")).toBeInTheDocument();
    expect(screen.getByText("Votre argent arrive par Mobile Money après chaque remise.")).toBeInTheDocument();
    const sellerBlock = screen.getByRole("heading", { name: "Ouvrez votre boutique en une après-midi." }).closest("section")!;
    expect(within(sellerBlock).getByRole("link", { name: "Ouvrir ma boutique" })).toHaveAttribute("href", "/sell");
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
    const { container } = await act(async () =>
      render(
        <NextIntlClientProvider locale="en" messages={english}>
          <HomePage />
        </NextIntlClientProvider>,
      ),
    );
    await waitFor(() => expect(screen.queryAllByText("Loading…")).toHaveLength(0));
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

  it("arrivals this week or latest", async () => {
    getHome.mockResolvedValue(home({ count: 12, thisWeek: false }));
    const { unmount } = await renderHome();
    expect(screen.getByText("Derniers arrivés")).toBeInTheDocument();
    expect(screen.queryByText("Arrivés cette semaine")).toBeNull();
    expect(within(screen.getByRole("list", { name: "Livres arrivés sur les étagères" })).getAllByRole("listitem")).toHaveLength(12);
    unmount();

    getHome.mockResolvedValue(home({ count: 5, thisWeek: true }));
    await renderHome();
    expect(screen.getByText("Arrivés cette semaine")).toBeInTheDocument();
    // Those 5, then the bookshops' tile that ends the short row.
    const items = within(railList()).getAllByRole("listitem");
    expect(items).toHaveLength(6);
    expect(items.filter((item) => item.dataset.slot !== "arrivals-invite")).toHaveLength(5);
    expect(screen.getByRole("link", { name: "Tout le catalogue →" })).toHaveAttribute("href", "/search");
  });

  it("no copy in stock leaves no empty box", async () => {
    getHome.mockResolvedValue(home({ count: 0, example: false, stores: false }));
    const { container } = await renderHome();

    // Arrivals: the invitation to bookshops instead of an empty rail.
    expect(screen.queryByRole("list", { name: "Livres arrivés sur les étagères" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Les premiers livres arrivent bientôt." })).toBeInTheDocument();
    const invitations = screen.getAllByRole("link", { name: "Ouvrir ma boutique" });
    expect(invitations).toHaveLength(2);
    // The hero's shelf does not depend on the stock: its books are all there. No « Les libraires ».
    expect(shelfList()).toBeInTheDocument();
    expect(spines()).toHaveLength(HERO_BOOKS.length);
    expect(container.querySelector("[data-slot=placeholder]")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Les libraires" })).toBeNull();
    expect(screen.getByRole("heading", { name: /Vous voyez l’exemplaire/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Voir ce livre" })).toBeNull();
    // Every list on the page has items.
    for (const list of screen.getAllByRole("list")) expect(within(list).queryAllByRole("listitem").length).toBeGreaterThan(0);
  });

  it("an example without a photo has no « Les photos » line", async () => {
    const data = home({ count: 2 });
    data.example = { ...copies(2)[1]!, photoUrl: null };
    getHome.mockResolvedValue(data);
    await renderHome();
    expect(screen.getByRole("link", { name: "Voir ce livre" })).toBeInTheDocument();
    expect(screen.queryByText("Les photos")).toBeNull();
  });

  it("the API down: static sections stay, the error state takes the data's place", async () => {
    const failure = new Error("GET /v1/home failed with status 500");
    getHome.mockRejectedValue(failure);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = await renderHome();
    // The failure is logged on the server, not swallowed.
    expect(logged).toHaveBeenCalledWith(expect.stringContaining("/v1/home"), failure);
    logged.mockRestore();
    // The hero asks nothing of the API: its search and its shelf stay.
    expect(screen.getByRole("link", { name: "Rechercher un livre" })).toBeInTheDocument();
    expect(spines()).toHaveLength(HERO_BOOKS.length);
    // Each data section (arrivals, shops) shows the error state in its place: no blank box.
    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(2);
    for (const alert of alerts) expect(alert).toHaveTextContent("Quelque chose a coincé de notre côté.");
    // Every section is named by a title that exists.
    for (const section of container.querySelectorAll("section[aria-labelledby]")) {
      const id = section.getAttribute("aria-labelledby")!;
      expect(container.querySelector(`#${id}`), id).not.toBeNull();
    }
    expect(container.querySelector("#semaine")).toHaveAttribute("aria-labelledby", "arrivages");
    expect(container.querySelector("#arrivages")).toHaveTextContent("Quelque chose a coincé de notre côté.");
    await userEvent.click(screen.getAllByRole("button", { name: "Réessayer" })[0]!);
    expect(refresh).toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Commander, sans envoyer dix messages" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Ouvrez votre boutique en une après-midi." })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Les libraires" })).toBeNull();
  });

  it("shelf spine by keyboard", async () => {
    getHome.mockResolvedValue(home());
    await renderHome();
    const links = within(shelfList()).getAllByRole("link");
    // One per chosen book, each named by its title and opening the search for it; the other books are drawing.
    expect(links).toHaveLength(HERO_BOOKS.length);
    expect(links.map((link) => link.textContent).sort()).toEqual(HERO_BOOKS.map((book) => book.fr.title).sort());
    for (const link of links) expect(link).toHaveAttribute("href", searchOf(link.textContent!));
    for (const plain of shelfList().querySelectorAll("[data-slot=shelf-plain]")) expect(plain).toHaveAttribute("aria-hidden", "true");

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
    expect(spines().map((spine) => spine.textContent).sort()).toEqual(HERO_BOOKS.map((book) => book.en.title).sort());
  });

  describe("every data level is drawn (0, 1, 2, a few, many)", () => {
    it("while the data loads: placeholders in each data section, the static ones already there", async () => {
      getHome.mockReturnValue(new Promise<HomeData>(() => {}));
      const { container } = renderPage();
      const loading = await screen.findAllByText("Chargement…");
      // The arrivals, the principle's example and the shops: the hero waits for nothing.
      expect(loading).toHaveLength(3);
      expect(spines()).toHaveLength(HERO_BOOKS.length);
      // Every loading status says so (the hero's live search keeps its own, empty until an answer).
      const statuses = screen.getAllByRole("status").filter((status) => status.dataset.slot !== "live-search-status");
      expect(statuses).toHaveLength(3);
      for (const status of statuses) expect(status).toHaveTextContent("Chargement…");
      expect(container.querySelectorAll("[data-slot=placeholder]").length).toBeGreaterThanOrEqual(6 + 1 + 2);
      expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Fraîchement posés sur les étagères" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Les libraires" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Ouvrez votre boutique en une après-midi." })).toBeInTheDocument();
      expect(screen.queryByRole("alert")).toBeNull();
      // Every section is named by a title that exists.
      for (const section of container.querySelectorAll("section[aria-labelledby]")) {
        expect(container.querySelector(`#${section.getAttribute("aria-labelledby")}`)).not.toBeNull();
      }
    });

    it.each([1, 2, 3, 5])("arrivals with %i copie(s): the row ends with the bookshops' tile", async (count) => {
      getHome.mockResolvedValue(home({ count, thisWeek: false }));
      await renderHome();
      const items = within(railList()).getAllByRole("listitem");
      expect(items).toHaveLength(count + 1);
      const tile = items.at(-1)!;
      expect(tile).toHaveAttribute("data-slot", "arrivals-invite");
      // It stretches to the row's end.
      expect(tile).toHaveClass("grow!");
      expect(within(tile).getByText("D’autres exemplaires arrivent chaque semaine.")).toBeInTheDocument();
      expect(within(tile).getByRole("link", { name: "Ouvrir ma boutique" })).toHaveAttribute("href", "/sell");
      // Only real copies before it.
      expect(items.slice(0, -1).every((item) => within(item).getByRole("link").getAttribute("href")!.startsWith("/books/"))).toBe(true);
    });

    it.each([6, 12])("arrivals with %i copies fill the row: no tile", async (count) => {
      getHome.mockResolvedValue(home({ count }));
      const { container } = await renderHome();
      expect(within(railList()).getAllByRole("listitem")).toHaveLength(count);
      expect(container.querySelector("[data-slot=arrivals-invite]")).toBeNull();
    });

    it.each([
      // shops, the tile's columns on a phone (2 to a row), on desktop (4 to a row)
      [1, "col-span-1", "desktop:col-span-3"],
      [2, "hidden", "desktop:col-span-2"],
      [3, "col-span-1", "desktop:col-span-1"],
      [5, "col-span-1", "desktop:col-span-3"],
      [6, "hidden", "desktop:col-span-2"],
    ])("%i shop(s): the bookshops' tile ends the last row", async (count, mobile, desktop) => {
      const data = home();
      data.stores = Array.from({ length: count }, (_, index) => ({ slug: `boutique-${index}`, name: `Boutique ${index}`, district: "Akwa", inStock: index + 1 }));
      getHome.mockResolvedValue(data);
      await renderHome();
      const shops = shopsSection();
      expect(shops.querySelectorAll("[data-slot=shop]")).toHaveLength(count);
      const tile = shops.querySelector("[data-slot=shops-invite]")!;
      expect(tile).not.toBeNull();
      expect(tile).toHaveClass(mobile, desktop);
      expect(within(tile as HTMLElement).getByText("Votre boutique ici.")).toBeInTheDocument();
      expect(within(tile as HTMLElement).getByRole("link", { name: "Ouvrir ma boutique" })).toHaveAttribute("href", "/sell");
    });

    it("4 shops fill their rows at both widths: no tile", async () => {
      const data = home();
      data.stores = Array.from({ length: 4 }, (_, index) => ({ slug: `boutique-${index}`, name: `Boutique ${index}`, district: "Akwa", inStock: 2 }));
      getHome.mockResolvedValue(data);
      await renderHome();
      expect(shopsSection().querySelectorAll("[data-slot=shop]")).toHaveLength(4);
      expect(shopsSection().querySelector("[data-slot=shops-invite]")).toBeNull();
    });

    it("one copy, one shop: every data section still filled with real content or an action", async () => {
      const data = home({ count: 1 });
      data.example = null;
      data.stores = [{ slug: "page-237", name: "Page 237", district: "Bastos", inStock: 1 }];
      getHome.mockResolvedValue(data);
      const { container } = await renderHome();
      expect(within(railList()).getAllByRole("listitem")).toHaveLength(2);
      expect(within(shopsSection()).getByText("1 livre")).toBeInTheDocument();
      expect(shopsSection().querySelector("[data-slot=shops-invite]")).toHaveClass("col-span-1", "desktop:col-span-3");
      // The principle: its explanation alone, no placeholder left.
      expect(screen.queryByRole("link", { name: "Voir ce livre" })).toBeNull();
      expect(container.querySelector("[data-slot=placeholder]")).toBeNull();
      for (const list of screen.getAllByRole("list")) expect(within(list).queryAllByRole("listitem", { hidden: true }).length).toBeGreaterThan(0);
    });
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
      for (const place of places()) expect(place).toHaveClass("hover:z-20", "focus-within:z-20");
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
