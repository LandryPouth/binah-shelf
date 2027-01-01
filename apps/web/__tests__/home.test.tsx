import type { BookCard, HomeData, SearchItem } from "@binah/openapi-client";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

const shelfList = () => screen.getByRole("list", { name: "L’étagère : des livres en stock" });
const railList = () => screen.getByRole("list", { name: "Livres arrivés sur les étagères" });
const shopsSection = () => screen.getByRole("heading", { name: "Les libraires" }).closest("section")!;

const sectionTitles = () => screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);

describe("/ (public home)", () => {
  beforeEach(() => {
    getHome.mockReset();
    refresh.mockClear();
  });

  it("sections in the boards' order from the API", async () => {
    getHome.mockResolvedValue(home({ count: 6 }));
    await renderHome();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Les livres de vos libraires, sur une seule étagère.");
    expect(screen.getByText("Livres neufs & d’occasion · au Cameroun")).toBeInTheDocument();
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
    const words = [container.textContent ?? "", ...labels].join(" ");
    expect(words.match(/\S*[éèêàâçôûùîï«»]\S*/gi) ?? []).toEqual([]);
    expect(words).not.toMatch(/\b(librairies?|libraires?|boutiques?|chercher|vendre|dès|exemplaires?)\b/i);
  });

  it("hero search and chips link to search", async () => {
    getHome.mockResolvedValue(home());
    await renderHome();

    // The hero's own search, which the bar's waits for (epic 01), in a <search> landmark.
    const search = document.querySelector<HTMLFormElement>("search > form[data-hero-search]")!;
    expect(search).not.toBeNull();
    expect(search).toHaveAttribute("action", "/search");
    expect(search).toHaveAttribute("method", "get");
    const field = within(search).getByRole("combobox", { name: "Rechercher un livre" });
    expect(field).toHaveAttribute("name", "q");
    // A GET form sends `?q=<field>`: « oyono » opens /search?q=oyono.
    await userEvent.type(field, "oyono");
    expect(new URLSearchParams(new FormData(search as HTMLFormElement) as unknown as Record<string, string>).toString()).toBe("q=oyono");

    const chips = within(screen.getByRole("navigation", { name: "Suggestions de recherche" })).getAllByRole("link");
    expect(chips.map((chip) => chip.textContent)).toEqual([
      "Programme de 3e",
      "Littérature camerounaise",
      "Développement personnel",
      "BD & mangas",
      "En anglais",
    ]);
    for (const chip of chips) expect(chip.getAttribute("href")).toMatch(/^\/search\?q=.+/);
    expect(chips[0]).toHaveAttribute("href", "/search?q=Programme+de+3e");
    // The chips' viewport leaves room for the focus ring (2 + 2 px) on every side, on a phone and
    // on desktop, and gives it back by a negative margin: nothing is clipped (review P3-8).
    const area = screen.getByRole("navigation", { name: "Suggestions de recherche" }).closest("[data-slot=scroll-area]")!;
    expect(area).toHaveClass("-mx-[18px]", "desktop:-mx-1");
    expect(area.querySelector("[data-slot=scroll-area-viewport]")).toHaveClass("px-[18px]", "py-1", "desktop:px-1");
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
    // The shelf is still drawn at its height: the bookshops' spine, then its 5 empty places; no « Les libraires ».
    const shelf = shelfList();
    expect(within(shelf).getAllByRole("listitem", { hidden: true })).toHaveLength(6);
    expect(within(shelf).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/sell"]);
    expect(container.querySelectorAll("[data-slot=shelf-place]")).toHaveLength(5);
    expect(screen.queryByRole("heading", { name: "Les libraires" })).toBeNull();
    expect(screen.getByRole("heading", { name: /Vous voyez l’exemplaire/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Voir ce livre" })).toBeNull();
    // Every list on the page has items.
    for (const list of screen.getAllByRole("list")) expect(within(list).queryAllByRole("listitem").length).toBeGreaterThan(0);
  });

  it("a few books: the shelf stays full, and an example without a photo has no « Les photos » line", async () => {
    const data = home({ count: 2 });
    data.example = { ...copies(2)[1]!, photoUrl: null };
    getHome.mockResolvedValue(data);
    await renderHome();
    // Two books, the bookshops' spine, three empty places: six places, as with a full shelf.
    const shelf = shelfList();
    expect(within(shelf).getAllByRole("listitem", { hidden: true })).toHaveLength(6);
    expect(within(shelf).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/books/livre-0", "/books/livre-1", "/sell"]);
    // The shelf's line and « Faites défiler » under it.
    expect(shelf.parentElement!.nextElementSibling).toHaveClass("bg-ink");
    expect(screen.getByRole("link", { name: "Faites défiler" })).toHaveAttribute("href", "#semaine");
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
    expect(screen.getByRole("combobox", { name: "Rechercher un livre" })).toBeInTheDocument();
    // Each data section (shelf, arrivals, shops) shows the error state in its place: no blank box.
    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(3);
    for (const alert of alerts) expect(alert).toHaveTextContent("Quelque chose a coincé de notre côté.");
    expect(container.querySelector("[data-slot=shelf-room]")).toContainElement(alerts[0]!);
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
    const shelf = screen.getByRole("list", { name: "L’étagère : des livres en stock" });
    const spines = within(shelf).getAllByRole("link");
    expect(spines).toHaveLength(6);

    // Tab from the last chip reaches the first spine, then the next: each a link to its book (its default copy).
    const chips = within(screen.getByRole("navigation", { name: "Suggestions de recherche" })).getAllByRole("link");
    chips.at(-1)!.focus();
    await userEvent.tab();
    expect(spines[0]).toHaveFocus();
    await userEvent.tab();
    expect(spines[1]).toHaveFocus();
    expect(spines[1]).toHaveAttribute("href", "/books/livre-1");
    expect(spines[1]).toHaveAccessibleName(/Livre fictif 1.*Voir le livre →/);

    // Focus brings the spine out and shows its bubble; the move exists only without reduced motion.
    const tip = spines[1]!.querySelector("[data-slot=shelf-tip]")!;
    expect(tip.className).toContain("group-focus-visible:opacity-100");
    const moves = spines[1]!.className.split(/\s+/).filter((name) => name.includes("translate") || name.includes("transition"));
    expect(moves.length).toBeGreaterThan(0);
    for (const name of moves) expect(name.startsWith("motion-safe:")).toBe(true);
    // Its focus is an outline, not a ring: the ring is the spine's own border. (The real lift
    // and focus are checked by computed style in the browser, cdt; jsdom has no CSS.)
    expect(spines[1]!.className).toContain("focus-visible:outline-solid");
    expect(spines[1]!.className).toContain("focus-visible:outline-accent");
    expect(spines[1]!.className).not.toContain("focus-visible:ring");
  });

  describe("every data level is drawn (0, 1, 2, a few, many)", () => {
    it("while the data loads: placeholders in each data section, the static ones already there", async () => {
      getHome.mockReturnValue(new Promise<HomeData>(() => {}));
      const { container } = renderPage();
      const loading = await screen.findAllByText("Chargement…");
      // The shelf, the arrivals, the principle's example and the shops.
      expect(loading).toHaveLength(4);
      // Every loading status says so (the hero's live search keeps its own, empty until an answer).
      const statuses = screen.getAllByRole("status").filter((status) => status.dataset.slot !== "live-search-status");
      expect(statuses).toHaveLength(4);
      for (const status of statuses) expect(status).toHaveTextContent("Chargement…");
      expect(container.querySelector("[data-slot=shelf-room]")!.tagName).toBe("OUTPUT");
      expect(container.querySelectorAll("[data-slot=placeholder]").length).toBeGreaterThanOrEqual(6 + 6 + 1 + 2);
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

    it.each([
      [0, 0, 5],
      [1, 1, 4],
      [2, 2, 3],
      [5, 5, 0],
    ])("the shelf with %i book(s): the books, the bookshops' spine, the empty places — six in all", async (count, books, places) => {
      const data = home({ count: 12 });
      data.shelf = copies(12).slice(0, count).map((item) => item.book);
      getHome.mockResolvedValue(data);
      const { container } = await renderHome();
      const shelf = shelfList();
      expect(within(shelf).getAllByRole("listitem", { hidden: true })).toHaveLength(6);
      const links = within(shelf).getAllByRole("link");
      expect(links).toHaveLength(books + 1);
      expect(links.at(-1)).toHaveAttribute("href", "/sell");
      expect(links.at(-1)).toHaveAccessibleName(/Vous êtes libraire \?.*Ouvrir ma boutique →/);
      expect(container.querySelectorAll("[data-slot=shelf-place]")).toHaveLength(places);
      // The hint speaks of books: shown only when there are some.
      const hint = screen.getByText("Passez sur l’étagère : chaque livre sort du rayon.");
      if (count === 0) expect(hint).toHaveClass("desktop:invisible");
      else expect(hint).not.toHaveClass("desktop:invisible");
    });

    it("a full shelf of 6 books has no invitation and no empty place", async () => {
      getHome.mockResolvedValue(home({ count: 12 }));
      const { container } = await renderHome();
      expect(within(shelfList()).getAllByRole("link").every((link) => link.getAttribute("href")!.startsWith("/books/"))).toBe(true);
      expect(container.querySelector("[data-slot=shelf-invite], [data-slot=shelf-place]")).toBeNull();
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
      data.shelf = copies(1).map((item) => item.book);
      data.example = null;
      data.stores = [{ slug: "page-237", name: "Page 237", district: "Bastos", inStock: 1 }];
      getHome.mockResolvedValue(data);
      const { container } = await renderHome();
      expect(within(shelfList()).getAllByRole("listitem", { hidden: true })).toHaveLength(6);
      expect(within(railList()).getAllByRole("listitem")).toHaveLength(2);
      expect(within(shopsSection()).getByText("1 livre")).toBeInTheDocument();
      expect(shopsSection().querySelector("[data-slot=shops-invite]")).toHaveClass("col-span-1", "desktop:col-span-3");
      // The principle: its explanation alone, no placeholder left.
      expect(screen.queryByRole("link", { name: "Voir ce livre" })).toBeNull();
      expect(container.querySelector("[data-slot=placeholder]")).toBeNull();
      for (const list of screen.getAllByRole("list")) expect(within(list).queryAllByRole("listitem", { hidden: true }).length).toBeGreaterThan(0);
    });
  });

  describe("the hero moves as on board Main, and not at all with reduced motion", () => {
    const hero = () => screen.getByRole("heading", { level: 1 }).closest("section")!;
    const animated = (root: Element, name: string) =>
      [...root.querySelectorAll("*")].filter((element) => element.getAttribute("class")?.split(/\s+/).includes(`motion-safe:animate-${name}`));

    function pointer(target: Element, type: string, pointerType: string) {
      const event = new MouseEvent(type, { bubbles: true, clientX: 300, clientY: 200 });
      Object.defineProperty(event, "pointerType", { value: pointerType });
      target.dispatchEvent(event);
    }

    it("lamp, words, letters, books and ribbon: each motion of the board, every one behind motion-safe", async () => {
      getHome.mockResolvedValue(home({ count: 12 }));
      await renderHome();
      const root = hero();
      // Every animation class in the hero only applies without reduced motion (the lamp's
      // `data-follow:animate-none` stops one), so with it the hero is its still final state.
      const classes = [...root.querySelectorAll("*")].flatMap((element) => (element.getAttribute("class") ?? "").split(/\s+/));
      // (The shared button's colour transition and 1 px press are not the hero's movements.)
      const motions = classes.filter((name) => /animate-|transition-(transform|\[translate\])|-translate-y-10/.test(name));
      expect(motions.length).toBeGreaterThan(0);
      for (const name of motions) expect(name.startsWith("motion-safe:") || name === "data-follow:animate-none", name).toBe(true);

      expect(animated(root, "bs-drift")).toHaveLength(1);
      // Eyebrow, title, then the search column: the board's .rise, .d1, .d2.
      const rising = animated(root, "bs-rise");
      expect(rising).toHaveLength(3);
      expect(rising[1]).toHaveClass("motion-safe:[animation-delay:80ms]");
      expect(rising[2]).toHaveClass("motion-safe:[animation-delay:180ms]");
      // « Binah » written letter by letter (.w1–.w5).
      const letters = animated(root, "bs-letter");
      expect(letters.map((letter) => letter.textContent).join("")).toBe("Binah");
      expect(letters.map((letter) => (letter as HTMLElement).style.animationDelay)).toEqual(["50ms", "250ms", "450ms", "600ms", "750ms"]);
      // Each book falls onto the shelf in turn (.s1–.s6), its spine lifting with the board's spring.
      const books = animated(root, "bs-drop");
      expect(books).toHaveLength(6);
      expect(books.map((book) => (book as HTMLElement).style.animationDelay)).toEqual(["1100ms", "1300ms", "1450ms", "1600ms", "1750ms", "2100ms"]);
      expect(within(shelfList()).getAllByRole("link")[0]).toHaveClass("motion-safe:ease-[cubic-bezier(.2,1.5,.4,1)]", "motion-safe:duration-400");
      // The fifth book carries the swaying ribbon.
      expect(animated(root, "bs-ribbon")).toHaveLength(1);
      expect(within(shelfList()).getAllByRole("listitem")[4]!.querySelector("[data-slot=shelf-ribbon]")).not.toBeNull();
    });

    it("the outlined « Binah » keeps a 2 px stroke whatever its scale (crisp, human's request of 30/11/2026)", async () => {
      getHome.mockResolvedValue(home());
      await renderHome();
      const word = hero().querySelector("svg text")!;
      expect(word.textContent).toBe("Binah");
      expect(word).toHaveAttribute("vector-effect", "non-scaling-stroke");
      expect(Number(word.getAttribute("stroke-width"))).toBeGreaterThanOrEqual(2);
    });

    it("on a phone the hero fills the first screen and its tall books rise behind the search and the chips, and a hovered or focused book comes in front (human's request of 30/11/2026)", async () => {
      getHome.mockResolvedValue(home());
      await renderHome();
      const list = shelfList();
      const words = hero().querySelector("[data-slot=hero-lamp]")!.parentElement!.nextElementSibling!;
      // The hero's words (title, search, chips) stand in front of the shelf.
      expect(words).toHaveClass("relative", "z-10");
      // The phone's shelf is tall and climbs behind them; desktop keeps the board's gap.
      const frame = list.closest("[class*='-mt-[']")!;
      expect(frame).toHaveClass("-mt-[120px]", "desktop:mt-11");
      expect(list.parentElement).toHaveClass("min-h-[260px]", "grow");
      // The hero fills the phone's first screen (small viewport, less the top bar), clear of the dock.
      expect(hero()).toHaveClass("min-h-[calc(100svh-84px)]", "pb-[calc(92px+env(safe-area-inset-bottom))]", "desktop:min-h-0");
      // A book the reader points at, or reaches with the keyboard, comes in front of the chips.
      for (const place of within(list).getAllByRole("listitem")) expect(place).toHaveClass("hover:z-20", "focus-within:z-20");
      // The row runs from gutter to gutter, and no spine's top shows between the search and the chips.
      expect(list).toHaveClass("w-full", "justify-between");
      for (const spine of within(list).getAllByRole("link")) expect(spine).toHaveClass("max-h-[calc(100%-72px)]", "desktop:max-h-none");
      // The bubble over the hero's words is opaque: the paragraph never reads through it.
      for (const tip of list.querySelectorAll("[data-slot=shelf-tip]")) {
        expect(tip).toHaveClass("bg-surface");
        expect(tip.className).not.toMatch(/glass/);
      }
    });

    it("the lamp follows the mouse, not a finger, and lets go when it leaves", async () => {
      getHome.mockResolvedValue(home());
      await renderHome();
      const lamp = hero().querySelector<HTMLElement>("[data-slot=hero-lamp]")!;
      pointer(hero(), "pointermove", "touch");
      expect(lamp).not.toHaveAttribute("data-follow");
      pointer(hero(), "pointermove", "mouse");
      expect(lamp).toHaveAttribute("data-follow");
      expect(lamp.style.getPropertyValue("--lamp-x")).toMatch(/%$/);
      pointer(hero(), "pointerleave", "mouse");
      expect(lamp).not.toHaveAttribute("data-follow");
      expect(lamp.style.getPropertyValue("--lamp-x")).toBe("");
    });

    it("with reduced motion the lamp stays where the board leaves it, whatever the pointer does", async () => {
      const original = window.matchMedia;
      window.matchMedia = ((query: string) => ({ ...original(query), matches: query.includes("reduce") })) as typeof window.matchMedia;
      try {
        getHome.mockResolvedValue(home());
        await renderHome();
        const lamp = hero().querySelector<HTMLElement>("[data-slot=hero-lamp]")!;
        pointer(hero(), "pointermove", "mouse");
        expect(lamp).not.toHaveAttribute("data-follow");
        expect(lamp.style.getPropertyValue("--lamp-x")).toBe("");
        expect(lamp.style.translate).toBe("var(--lamp-x, 70%) var(--lamp-y, 40%)");
      } finally {
        window.matchMedia = original;
      }
    });
  });
});
