import type { BookPage as BookPageData } from "@binah/openapi-client";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";
import en from "../messages/en.json";
import messages from "../messages/fr.json";

const getBookPage = vi.fn();
vi.mock("@/lib/books", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/books")>()),
  getBookPage: (...args: unknown[]) => getBookPage(...args),
}));

const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
const redirect = vi.fn((to: string) => {
  throw new Error(`NEXT_REDIRECT ${to}`);
});
const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  notFound: () => notFound(),
  redirect: (to: string) => redirect(to),
  usePathname: () => "/books/les-impatientes",
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn(), refresh }),
  useSearchParams: () => new URLSearchParams(),
}));

/** The heart (story 06-06): the session and the kept state the server reads for its first paint. */
const getSessionUser = vi.fn();
vi.mock("@/lib/session", () => ({ getSessionUser: () => getSessionUser() }));
vi.mock("@/lib/api", () => ({ visitorApi: () => Promise.resolve({}) }));
const readKeptIds = vi.fn();
vi.mock("@/lib/shelf", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/shelf")>()),
  readKeptIds: () => readKeptIds(),
}));
/** The copies already in the cart (story 07-02): « Ajouter au panier » keeps their quantity. */
const readCartListingIds = vi.fn();
vi.mock("@/lib/cart", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cart")>()),
  readCartListingIds: () => readCartListingIds(),
}));
/** A server component in the app; here its children render inside the test's own provider. */
vi.mock("@/components/shell/client-messages", () => ({
  ClientMessages: ({ children }: { children: React.ReactNode }) => children,
}));
const toast = { error: vi.fn(), info: vi.fn(), success: vi.fn() };
vi.mock("sonner", () => ({ toast }));
/** The router's link as it is, its « replace » and « scroll » readable in the test (story 15-13). */
vi.mock("next/link", async (importOriginal) => {
  const { default: NextLink } = await importOriginal<typeof import("next/link")>();
  return {
    default: (props: React.ComponentProps<typeof NextLink>) => (
      <NextLink {...props} data-replace={props.replace ? "" : undefined} data-scroll={props.scroll === false ? "false" : undefined} />
    ),
  };
});
const fetchMock = vi.fn<typeof fetch>();

const { default: BookPage } = await import("@/app/[locale]/(reader)/books/[slug]/page");
const { resetShelfSync } = await import("@/lib/shelf-sync");

const NBSP = " ";
/** The narrow no-break space the price formats put between groups, around the range's dash, and before « F ». */
const RANGE_SPACE = "\u202f";
/** `getByText` collapses every space to a plain one by default: these queries keep the exact no-break spaces. */
const EXACT = { normalizer: (text: string) => text };
const F = (n: string) => `${n.replace(" ", NBSP)}${NBSP}F`;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const photo = (name: string) => `https://res.cloudinary.com/binah/image/upload/c_limit,h_1600,w_1600/e_improve/f_auto,q_auto/v1/binah-shelf/listings/${name}`;

type Offer = BookPageData["offers"][number];
/** A shop's words as written, in French, as the API sends them to a French page (story 12-04). */
const asWritten = (text: string): NonNullable<Offer["description"]> => ({ value: text, original: text, sourceLang: "fr", lang: "fr", status: "same-language" });
/** A shop with no delivery zone (story 07-03): « Retrait à la boutique ». */
const PICKUP_ONLY: Offer["handover"] = { deliveryFromXaf: null, pickup: true, zones: [], grid: { districts: [], rests: [] }, pickupAddress: null, pickupNote: null, pausedUntil: null };
const offer = (n: number, name: string, priceXaf: number, over: Partial<Offer> = {}): Offer => ({
  listingId: id(n),
  store: { slug: name.toLowerCase().replace(/\W+/g, "-"), name, district: "Akwa", city: "DOUALA" },
  priceXaf,
  condition: "GOOD",
  quantity: 2,
  photos: [],
  coverIncluded: false,
  tableOfContentsUrl: null,
  language: "fr",
  title: null,
  description: null,
  handover: PICKUP_ONLY,
  ...over,
});

const FEUILLETS = offer(1, "Feuillets", 3800, {
  quantity: 1,
  description: asWritten("Coin inférieur corné.\nToutes les pages sont là."),
  photos: [photo("couverture"), photo("coin"), photo("dos")],
});
const ESSOS = offer(2, "Les Bouquins d’Essos", 4500, { condition: "VERY_GOOD", store: { slug: "essos", name: "Les Bouquins d’Essos", district: "Essos", city: "YAOUNDE" } });
const PAGE = offer(3, "Page 237", 7500, { condition: "NEW", quantity: 3, store: { slug: "page-237", name: "Page 237", district: "Bastos", city: "YAOUNDE" } });

const book: BookPageData = {
  slug: "les-impatientes",
  addresses: { fr: "les-impatientes", en: "les-impatientes" },
  title: "Les Impatientes",
  author: "Djaïli Amadou Amal",
  isbn: "9782490155111",
  rayon: "ROMANS",
  language: "fr",
  publisher: "Emmanuelle Collas",
  publishedYear: 2020,
  format: "BROCHE",
  pages: 240,
  // Story 12-06: the work's summary as a French reader reads it, written in French.
  summary: {
    value: "Trois femmes du Sahel, trois destins liés par le mariage forcé et la polygamie.",
    original: "Trois femmes du Sahel, trois destins liés par le mariage forcé et la polygamie.",
    sourceLang: "fr",
    lang: "fr",
    status: "same-language",
  },
  picture: null,
  coverCredit: null,
  offers: [FEUILLETS, ESSOS, PAGE],
  shopsCount: 3,
  minPriceXaf: 3800,
  maxPriceXaf: 7500,
  sameRayon: [],
  otherTitles: [],
  joinable: false,
};

/** `listing`: the address's `?listing=` (null: none). */
async function renderPage(page: BookPageData | null, listing: string | string[] | null = null, locale: "fr" | "en" = "fr", language?: string | string[]) {
  getBookPage.mockResolvedValue(page);
  const element = await BookPage({
    params: Promise.resolve({ slug: "les-impatientes", locale }),
    searchParams: Promise.resolve({ ...(listing === null ? {} : { listing }), ...(language === undefined ? {} : { language }) }),
  });
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : messages}>
      {element}
    </NextIntlClientProvider>,
  );
}

const rows = () => [...document.querySelectorAll<HTMLElement>("[data-slot=offer]")];
const scrollIntoView = vi.fn();

describe("/books/[slug] (story 04-09: every shop's offer)", () => {
  beforeEach(() => {
    getSessionUser.mockReset().mockResolvedValue(null);
    readKeptIds.mockReset().mockResolvedValue(new Set());
    readCartListingIds.mockReset().mockResolvedValue(new Set());
    toast.info.mockReset();
    push.mockReset();
    toast.error.mockReset();
    toast.success.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    getBookPage.mockReset();
    notFound.mockClear();
    redirect.mockClear();
    scrollIntoView.mockReset();
    Element.prototype.scrollIntoView = scrollIntoView;
    // Each test is a new tab: no copy turned yet.
    resetShelfSync();
  });

  it("the header: title, author, tags, and « 3 boutiques · 3 800 – 7 500 F » (story 16-01)", async () => {
    await renderPage(book);
    expect(getBookPage).toHaveBeenCalledWith("les-impatientes", undefined, "fr");
    expect(screen.getByRole("heading", { level: 1, name: "Les Impatientes" })).toHaveClass("font-serif", "text-ink");
    expect(screen.getAllByText("Djaïli Amadou Amal").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Romans").length).toBeGreaterThan(0);
    expect(screen.getByText("Français")).toBeInTheDocument();
    const count = document.querySelector<HTMLElement>("[data-slot=offers-count]")!;
    expect(count.textContent).toBe(`3 boutiques·3${RANGE_SPACE}800${RANGE_SPACE}–${RANGE_SPACE}7${RANGE_SPACE}500${RANGE_SPACE}F`);
    expect(count).not.toHaveTextContent("dès");
  });

  it("two shops at the same price: « 2 boutiques · 6 500 F », one price (story 16-01)", async () => {
    await renderPage({ ...book, offers: [{ ...ESSOS, priceXaf: 6500 }, { ...PAGE, priceXaf: 6500 }], shopsCount: 2, minPriceXaf: 6500, maxPriceXaf: 6500 });
    expect(document.querySelector("[data-slot=offers-count]")!.textContent).toBe(`2 boutiques·6${RANGE_SPACE}500${RANGE_SPACE}F`);
    const bar = document.querySelector<HTMLElement>("[data-slot=glass-bar]")!;
    expect(within(bar).getByText(`6${RANGE_SPACE}500${RANGE_SPACE}F`, EXACT)).toBeInTheDocument();
  });

  it("the phone's bar floats in the islands' glass, and the page keeps room under its last offer (story 16-04)", async () => {
    await renderPage(book);
    const bar = document.querySelector<HTMLElement>("[data-slot=glass-bar]")!;
    expect(bar).toHaveClass("glass");
    expect(bar).not.toHaveClass("glass-panel");
    // The bar floats 10 px over the tab bar; the article keeps the room for both (`--tab-bar`, tokens.css).
    expect(bar).toHaveClass("bottom-[calc(var(--tab-bar)+10px)]");
    expect(document.querySelector("[data-slot=book-page]")).toHaveClass("pb-[calc(var(--tab-bar)+28px)]", "desktop:pb-0");
  });

  it("in English: « 3 shops · 3,800 – 7,500 FCFA » in the header and the phone's bar (story 16-01)", async () => {
    await renderPage(book, null, "en");
    expect(document.querySelector("[data-slot=offers-count]")!.textContent).toBe(`3 shops·3,800${RANGE_SPACE}–${RANGE_SPACE}7,500\u00a0FCFA`);
    const bar = document.querySelector<HTMLElement>("[data-slot=glass-bar]")!;
    expect(within(bar).getByText("3 shops")).toBeInTheDocument();
    expect(within(bar).getByText(`3,800${RANGE_SPACE}–${RANGE_SPACE}7,500\u00a0FCFA`, EXACT)).toBeInTheDocument();
  });

  it("in English, one offer: « 1 shop · 7,500 FCFA » (story 16-01)", async () => {
    await renderPage({ ...book, offers: [PAGE], shopsCount: 1, minPriceXaf: 7500, maxPriceXaf: 7500 }, null, "en");
    expect(document.querySelector("[data-slot=offers-count]")!.textContent).toBe("1 shop·7,500\u00a0FCFA");
  });

  it("its structured data: Book, AggregateOffer in XAF from the offers it shows (story 14-06)", async () => {
    const { container } = await renderPage(book);
    const scripts = container.querySelectorAll('script[type="application/ld+json"]');
    expect(scripts).toHaveLength(1);
    expect(JSON.parse(scripts[0]!.innerHTML)).toMatchObject({
      "@type": "Book",
      name: "Les Impatientes",
      url: "http://localhost:3000/fr/books/les-impatientes",
      offers: { "@type": "AggregateOffer", priceCurrency: "XAF", lowPrice: 3800, highPrice: 7500, offerCount: 3, availability: "https://schema.org/InStock" },
    });
  });

  it("one offer: « 1 boutique · 7 500 F », no « dès »", async () => {
    await renderPage({ ...book, offers: [PAGE], shopsCount: 1, minPriceXaf: 7500, maxPriceXaf: 7500 });
    expect(document.querySelector("[data-slot=offers-count]")!.textContent).toBe(`1 boutique·7${RANGE_SPACE}500${RANGE_SPACE}F`);
  });

  it("an older API without maxPriceXaf: the header falls back to the lowest price", async () => {
    const { maxPriceXaf: _dropped, ...older } = book;
    await renderPage(older as BookPageData);
    expect(document.querySelector("[data-slot=offers-count]")!.textContent).toBe(`3 boutiques·3${RANGE_SPACE}800${RANGE_SPACE}F`);
  });

  it("lists every offer in the API's order: shop, where, condition, price, stock", async () => {
    await renderPage(book);
    expect(screen.getByRole("heading", { level: 2, name: "Où l'acheter" })).toBeInTheDocument();
    expect(screen.getByText("Du moins cher au plus cher")).toBeInTheDocument();
    expect(rows()).toHaveLength(3);
    const [first, second, third] = rows();
    expect(within(first!).getByRole("link", { name: "Feuillets" })).toHaveAttribute("href", "/stores/feuillets");
    expect(within(first!).getByText("Akwa, Douala")).toBeInTheDocument();
    expect(within(first!).getAllByText("Bon état").length).toBeGreaterThan(0);
    expect(within(first!).getAllByText(F("3 800"))[0]).toHaveClass("font-mono");
    // Quantity 1 is the shop's last copy of it; more is a count.
    expect(within(first!).getAllByText("Dernier exemplaire")[0]).toHaveClass("text-accent-strong");
    expect(within(second!).getByText("Les Bouquins d’Essos")).toBeInTheDocument();
    expect(within(second!).getAllByText("Très bon état").length).toBeGreaterThan(0);
    expect(within(third!).getAllByText("3 en stock").length).toBeGreaterThan(0);
    expect(within(third!).getAllByText("Neuf")[0]).toHaveClass("bg-ok-soft", "text-ok");
    // Rows, not cards (ui-rules), in a list.
    expect(screen.getAllByRole("list").some((list) => list.getAttribute("data-slot") === "offers")).toBe(true);
    // Story 07-01: each offer row has its own « Ajouter au panier », named by its shop, condition and price.
    expect(screen.getAllByRole("button", { name: /panier/i })).toHaveLength(3);
    expect(within(first!).getByRole("button", { name: /^Ajouter au panier l’exemplaire de Feuillets, Bon état, 3.800.F$/ })).toHaveTextContent("Ajouter au panier");
    expect(screen.queryByText(/Si celui-ci part|D'autres boutiques l'ont|Cet exemplaire est épuisé|Vendu par/)).toBeNull();
  });

  it("story 10-05 (review round 2): each offer row has its own « Signaler », named by its shop, condition and price", async () => {
    await renderPage(book);
    const [first, second, third] = rows();
    expect(screen.getAllByRole("button", { name: /^Signaler l’exemplaire de / })).toHaveLength(3);
    expect(within(first!).getByRole("button", { name: /^Signaler l’exemplaire de Feuillets, Bon état, 3.800.F$/ })).toHaveTextContent("Signaler");
    expect(within(second!).getByRole("button", { name: /^Signaler l’exemplaire de Les Bouquins d’Essos, Très bon état, 4.500.F$/ })).toBeInTheDocument();
    expect(within(third!).getByRole("button", { name: /^Signaler l’exemplaire de Page 237, Neuf, 7.500.F$/ })).toBeInTheDocument();
  });

  it("« Dernier exemplaire »: quantity 1 and no other offer of that shop on the page", async () => {
    const second = offer(4, "Feuillets", 5200, { quantity: 1, store: FEUILLETS.store });
    const lone = offer(5, "Kiosque", 6000, { quantity: 1 });
    await renderPage({ ...book, offers: [FEUILLETS, second, lone] });
    const [first, other, third] = rows();
    // Feuillets has two copies here, one each: neither is its last.
    expect(within(first!).queryAllByText("Dernier exemplaire")).toEqual([]);
    expect(within(other!).queryAllByText("Dernier exemplaire")).toEqual([]);
    expect(within(first!).getAllByText("1 en stock").length).toBeGreaterThan(0);
    expect(within(third!).getAllByText("Dernier exemplaire").length).toBeGreaterThan(0);
  });

  it("the shop's description is text, its line breaks kept, never HTML", async () => {
    await renderPage({ ...book, offers: [{ ...FEUILLETS, description: asWritten("<b>Gras</b> et <img src=x onerror=alert(1)>\nSeconde ligne") }] });
    const description = rows()[0]!.querySelector<HTMLElement>("[data-slot=offer-description]")!;
    expect(description.textContent).toBe("<b>Gras</b> et <img src=x onerror=alert(1)>\nSeconde ligne");
    expect(description.querySelector("b, img")).toBeNull();
    expect(description).toHaveClass("whitespace-pre-line", "line-clamp-3");
  });

  describe("a shop's words in the reader's language (story 12-04)", () => {
    const NOTES = "Notes au crayon sur les premières pages";
    const translated: NonNullable<Offer["description"]> = { value: "Pencil notes on the first pages", original: NOTES, sourceLang: "fr", lang: "en", status: "translated" };

    it("translated description toggles with lang: label, « Voir l’original », back to the translation", async () => {
      await renderPage({ ...book, offers: [{ ...FEUILLETS, description: translated }] });
      const row = rows()[0]!;
      const text = row.querySelector<HTMLElement>("[data-slot=offer-description]")!;
      expect(text).toHaveTextContent("Pencil notes on the first pages");
      expect(text).toHaveAttribute("lang", "en");
      expect(within(row).getByText(/Traduit automatiquement/)).toBeInTheDocument();
      const toggle = within(row).getByRole("button", { name: "Voir l’original" });
      expect(toggle).not.toHaveAttribute("aria-pressed");
      expect(toggle).toHaveClass("min-h-11");
      await userEvent.click(toggle);
      expect(row.querySelector("[data-slot=offer-description]")).toHaveTextContent(NOTES);
      expect(row.querySelector("[data-slot=offer-description]")).toHaveAttribute("lang", "fr");
      await userEvent.click(within(row).getByRole("button", { name: "Voir la traduction" }));
      expect(row.querySelector("[data-slot=offer-description]")).toHaveTextContent("Pencil notes on the first pages");
    });

    it("words as written: no label, no toggle, their own language", async () => {
      await renderPage({ ...book, offers: [{ ...FEUILLETS, description: { ...translated, value: NOTES, lang: "fr", status: "failed" } }] });
      const row = rows()[0]!;
      expect(row.querySelector("[data-slot=offer-description]")).toHaveAttribute("lang", "fr");
      expect(within(row).queryByText(/Traduit automatiquement/)).toBeNull();
      expect(within(row).queryByRole("button", { name: "Voir l’original" })).toBeNull();
    });

    it("asks the API in the page's language", async () => {
      getBookPage.mockResolvedValue(book);
      await BookPage({ params: Promise.resolve({ slug: "les-impatientes", locale: "en" }), searchParams: Promise.resolve({}) });
      expect(getBookPage).toHaveBeenLastCalledWith("les-impatientes", undefined, "en");
    });
  });

  describe("a description clamped to three lines", () => {
    /** The description's paragraph is `lines` tall for a three-line box (jsdom does no layout). */
    let spies: MockInstance[] = [];
    function measured(lines: number) {
      spies = [
        vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
          return this.dataset.slot === "offer-description" ? lines * 20 : 0;
        }),
        vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
          return this.dataset.slot === "offer-description" ? 60 : 0;
        }),
      ];
    }
    afterEach(() => spies.forEach((spy) => spy.mockRestore()));

    it("that fits: no « Lire la suite », whatever its length", async () => {
      measured(3);
      await renderPage({ ...book, offers: [{ ...PAGE, description: asWritten("Exemplaire neuf. ".repeat(20)) }] });
      expect(rows()[0]!.querySelector("[data-slot=offer-description]")).toHaveClass("line-clamp-3");
      expect(screen.queryByRole("button", { name: /Lire la suite/ })).toBeNull();
    });

    it("that runs over: the computer opens it in place, the phone opens the copy's drawer", async () => {
      measured(5);
      await renderPage({ ...book, offers: [{ ...PAGE, description: asWritten("Court.") }] });
      const [phone, computer] = within(rows()[0]!).getAllByRole("button", { name: /^Lire la suite/ });
      expect(phone).toHaveClass("desktop:hidden");
      expect(computer).toHaveClass("hidden", "desktop:inline");
      expect(computer).toHaveAttribute("aria-expanded", "false");
      await userEvent.click(computer!);
      expect(screen.getByRole("button", { name: "Réduire" })).toHaveAttribute("aria-expanded", "true");
      expect(rows()[0]!.querySelector("[data-slot=offer-description]")).toHaveClass("desktop:line-clamp-none");
      await userEvent.click(phone!);
      const drawer = await screen.findByRole("dialog", { name: "L’exemplaire" });
      expect(within(drawer).getByText("Court.")).toBeInTheDocument();
    });
  });

  describe("a book in several languages (story 15-11)", () => {
    const ENGLISH = offer(4, "Page 237", 3000, { language: "en", quantity: 1, store: PAGE.store });
    const FRENCH = offer(5, "Page 237", 6000, { language: "fr", quantity: 1, store: PAGE.store });
    const UNKNOWN = offer(6, "Feuillets", 8000, { language: null });
    const mixed: BookPageData = { ...book, language: null, offers: [ENGLISH, FRENCH, UNKNOWN], shopsCount: 2 };
    const where = (row: HTMLElement) => row.querySelector("[data-slot=offer-language]")?.textContent ?? null;

    it("each row says its copy's language under the shop's place; the header has no language tag", async () => {
      await renderPage(mixed);
      expect(rows().map(where)).toEqual(["Anglais", "Français", "Langue non précisée"]);
      expect(screen.queryByText("Français", { selector: "p span.rounded-full" })).toBeNull();
    });

    it("in English", async () => {
      await renderPage(mixed, null, "en");
      expect(rows().map(where)).toEqual(["English", "French", "Language not given"]);
    });

    it("« Dernier exemplaire » per shop and language: one of each language is the last of both", async () => {
      await renderPage(mixed);
      expect(rows().map((row) => within(row).queryAllByText("Dernier exemplaire").length > 0)).toEqual([true, true, false]);
    });

    it("« L'exemplaire » names the language", async () => {
      await renderPage(mixed);
      await userEvent.setup().click(within(rows()[0]!).getByRole("button", { name: /^L’exemplaire de Page 237|^Voir les photos/ }));
      const copy = await waitFor(() => {
        const found = document.querySelector<HTMLElement>("[data-slot=offer-copy]");
        expect(found).not.toBeNull();
        return found!;
      });
      expect(within(copy).getByText("Langue").parentElement).toHaveTextContent("LangueAnglais");
    });

    it("every button naming a copy says its language: one shop, one price, two languages", async () => {
      const store = PAGE.store;
      const twins: BookPageData = {
        ...book,
        language: null,
        offers: [offer(4, "Page 237", 3000, { language: "en", store }), offer(5, "Page 237", 3000, { language: "fr", store })],
        shopsCount: 1,
        minPriceXaf: 3000,
        maxPriceXaf: 3000,
      };
      // The accessible names that name a copy: its photo, « L'exemplaire », the heart, the cart, « Signaler ».
      const names = () =>
        rows().map((row) =>
          within(row)
            .getAllByRole("button")
            .map((button) => button.getAttribute("aria-label") ?? button.textContent ?? "")
            .filter((name) => name.includes("Page 237, ")),
        );
      for (const [locale, said] of [["fr", ["Bon état, Anglais, ", "Bon état, Français, "]], ["en", ["Good, English, ", "Good, French, "]]] as const) {
        const page = await renderPage(twins, null, locale);
        names().forEach((row, n) => {
          expect(row, locale).toHaveLength(5);
          for (const name of row) expect(name).toContain(said[n]);
        });
        page.unmount();
      }
    });

    it("one language: no language in the buttons' names", async () => {
      await renderPage({ ...book, language: "fr" });
      expect(screen.queryAllByRole("button", { name: /Français/ })).toEqual([]);
    });

    it("one language: no language on the rows, the header's tag as before", async () => {
      await renderPage({ ...book, language: "fr" });
      expect(rows().map(where)).toEqual([null, null, null]);
      expect(screen.getByText("Français")).toBeInTheDocument();
    });
  });

  describe("a copy under the book's other title (story 15-12)", () => {
    const ENGLISH = offer(4, "Page 237", 3000, { language: "en", title: "Houseboy", quantity: 1, store: PAGE.store });
    const paired: BookPageData = { ...book, title: "Une vie de boy", offers: [ENGLISH, ESSOS], shopsCount: 2 };
    const where = (row: HTMLElement) => row.querySelector("[data-slot=offer-language]")?.textContent ?? null;
    const bar = () => document.querySelector<HTMLElement>("[data-slot=bar-title]");

    it("its row says that title and its language, its buttons name it; the other rows say their language alone", async () => {
      await renderPage(paired);
      expect(rows().map(where)).toEqual(["Houseboy · Anglais", "Français"]);
      const names = within(rows()[0]!)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label") ?? button.textContent ?? "")
        .filter((name) => name.includes("Page 237, "));
      expect(names.length).toBeGreaterThanOrEqual(3);
      for (const name of names) expect(name).toContain("Bon état, Houseboy, Anglais, ");
      // Not every copy is under that title: the bar counts the shops.
      expect(bar()).toBeNull();
    });

    it("one language among the offers: the other title is still said with its language", async () => {
      await renderPage({ ...paired, offers: [ENGLISH], shopsCount: 1 }, null, "en");
      expect(rows().map(where)).toEqual(["Houseboy · English"]);
    });

    it("every copy under it: the phone bar says the title and its language, and its cart button names it", async () => {
      await renderPage({ ...paired, offers: [ENGLISH], shopsCount: 1, minPriceXaf: 3000, maxPriceXaf: 3000 });
      expect(bar()).toHaveTextContent("Houseboy · Anglais");
      expect(within(bar()!.parentElement!.parentElement!).getByRole("button", { name: /Houseboy/ })).toBeInTheDocument();
    });

    // Review round 1, P2-5: the title the reader is told, where the copy leaves the page's own words.
    const READER = { id: "u1", name: "Aïcha Ngono", email: "aicha@example.com", roles: ["READER"] };
    const otherShop = () =>
      new Response(JSON.stringify({ error: { code: "CART_OTHER_SHOP", message: "…", details: { store: { name: "Le Comptoir" } }, requestId: "r" } }), {
        status: 409,
        headers: { "content-type": "application/json" },
      });
    const drawerSays = async (button: HTMLElement) => {
      fetchMock.mockResolvedValueOnce(otherShop());
      fireEvent.click(button);
      return (await screen.findByRole("dialog")).textContent;
    };

    it("its row's cart names that title in the drawer of another shop's cart; so does the generated cover", async () => {
      getSessionUser.mockResolvedValue(READER);
      await renderPage({ ...paired, offers: [{ ...ENGLISH, photos: [] }, ESSOS] });
      expect(rows()[0]!.querySelector("[data-slot=book-cover]")).toHaveTextContent("Houseboy");
      expect(rows()[0]!.querySelector("[data-slot=book-cover]")).not.toHaveTextContent("Une vie de boy");
      const said = await drawerSays(within(rows()[0]!).getByRole("button", { name: /^Ajouter au panier/ }));
      expect(said).toContain("Houseboy");
      expect(said).not.toContain("Une vie de boy");
    });

    it("the phone bar's cart names it in that drawer too", async () => {
      getSessionUser.mockResolvedValue(READER);
      await renderPage({ ...paired, offers: [ENGLISH], shopsCount: 1, minPriceXaf: 3000, maxPriceXaf: 3000 });
      const said = await drawerSays(within(bar()!.parentElement!.parentElement!).getByRole("button", { name: /Houseboy/ }));
      expect(said).toContain("Houseboy");
      expect(said).not.toContain("Une vie de boy");
    });

    it("« L'exemplaire » has a « Titre » row", async () => {
      await renderPage(paired);
      await userEvent.setup().click(within(rows()[0]!).getByRole("button", { name: /^L’exemplaire de Page 237|^Voir les photos/ }));
      const copy = await waitFor(() => {
        const found = document.querySelector<HTMLElement>("[data-slot=offer-copy]");
        expect(found).not.toBeNull();
        return found!;
      });
      expect(within(copy).getByText("Titre").parentElement).toHaveTextContent("TitreHouseboy");
    });
  });

  describe("the choice of language (story 15-13, criterion 8)", () => {
    const ngoa: Offer["store"] = { slug: "ngoa", name: "Kiosque Ngoa-Ekellé", district: "Ngoa", city: "YAOUNDE" };
    const comptoir: Offer["store"] = { slug: "comptoir", name: "Le Comptoir", district: "Akwa", city: "DOUALA" };
    const ENGLISH = offer(4, "Kiosque Ngoa-Ekellé", 3000, { language: "en", store: ngoa });
    const FRENCH = offer(5, "Kiosque Ngoa-Ekellé", 6000, { language: "fr", store: ngoa });
    const OTHER = offer(6, "Le Comptoir", 8500, { language: "fr", store: comptoir });
    const UNKNOWN = offer(7, "Feuillets", 9000, { language: null });
    const two: BookPageData = { ...book, language: null, offers: [ENGLISH, FRENCH, OTHER], shopsCount: 2, minPriceXaf: 3000, maxPriceXaf: 8500 };
    const choices = (name = "Langue des exemplaires") => within(screen.getByRole("navigation", { name })).getAllByRole("link");
    const bar = () => document.querySelector("[data-slot=glass-bar]")!;
    const header = () => document.querySelector("[data-slot=offers-count]")!.textContent;
    const range = (from: string, to: string) => `${from.replace(" ", RANGE_SPACE)}${RANGE_SPACE}–${RANGE_SPACE}${to.replace(" ", RANGE_SPACE)}${RANGE_SPACE}F`;

    it("a language not chosen is an outlined chip: the outline's border wins over the button's transparent one", async () => {
      await renderPage(two);
      for (const link of choices().slice(1)) {
        expect(link).toHaveClass("border-border");
        expect(link).not.toHaveClass("border-transparent");
      }
    });

    it("above the list: « Toutes les langues », then each language with its copies, the page's first; links that replace the address", async () => {
      await renderPage(two);
      expect(choices().map((a) => [a.textContent, a.getAttribute("aria-label"), a.getAttribute("href")])).toEqual([
        ["Toutes les langues", null, "/books/les-impatientes"],
        ["Français · 2", "Français, 2 exemplaires", "/books/les-impatientes?language=fr"],
        ["Anglais · 1", "Anglais, 1 exemplaire", "/books/les-impatientes?language=en"],
      ]);
      for (const link of choices()) {
        expect(link).toHaveAttribute("data-replace");
        expect(link).toHaveAttribute("data-scroll", "false");
        expect(link.className).toContain("h-11");
      }
      expect(choices()[0]).toHaveAttribute("aria-current", "true");
      expect(choices()[1]).not.toHaveAttribute("aria-current");
      const nav = screen.getByRole("navigation", { name: "Langue des exemplaires" });
      expect(nav.compareDocumentPosition(document.querySelector("[data-slot=offers]")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(rows()).toHaveLength(3);
    });

    it("« Français »: the French copies, « 2 boutiques » and their prices, in the header and the phone's bar; title and picture unchanged", async () => {
      const pictured: BookPageData = { ...two, offers: [{ ...ENGLISH, photos: [photo("en")] }, FRENCH, OTHER] };
      await renderPage(pictured, null, "fr", "fr");
      expect(rows()).toHaveLength(2);
      expect(header()).toContain("2 boutiques");
      expect(header()).toContain(range("6 000", "8 500"));
      expect(bar().textContent).toContain("2 boutiques");
      expect(bar().textContent).toContain(range("6 000", "8 500"));
      expect(choices()[1]).toHaveAttribute("aria-current", "true");
      expect(choices()[0]).not.toHaveAttribute("aria-current");
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Les Impatientes");
      expect(document.querySelector("[data-slot=book-stand] img")?.getAttribute("src")).toContain("/listings/en");
      // The rows still say their language, as the page's offers are in two.
      expect(rows()[0]).toHaveTextContent("Français");
    });

    it("one copy left after the choice: the phone's bar adds it to the cart, the header « 1 boutique »", async () => {
      await renderPage(two, null, "fr", "en");
      expect(rows()).toHaveLength(1);
      expect(header()).toContain("1 boutique");
      expect(within(bar() as HTMLElement).getByRole("button", { name: /Ajouter au panier l’exemplaire de Kiosque Ngoa-Ekellé/ })).toBeInTheDocument();
      expect(within(bar() as HTMLElement).queryByRole("link")).toBeNull();
    });

    it("« Langue non précisée » is a choice of its own: ?language=unknown", async () => {
      await renderPage({ ...two, offers: [ENGLISH, FRENCH, UNKNOWN], maxPriceXaf: 9000 }, null, "fr", "unknown");
      expect(choices().at(-1)).toHaveTextContent("Langue non précisée · 1");
      expect(choices().at(-1)).toHaveAttribute("href", "/books/les-impatientes?language=unknown");
      expect(choices().at(-1)).toHaveAttribute("aria-current", "true");
      expect(rows()).toHaveLength(1);
      expect(header()).toContain("1 boutique");
    });

    it("?language= unknown here, repeated, or of no copy: ignored", async () => {
      for (const asked of ["de", ["fr", "en"], "nope"]) {
        const { unmount } = await renderPage(two, null, "fr", asked);
        expect(rows(), String(asked)).toHaveLength(3);
        expect(choices()[0]).toHaveAttribute("aria-current", "true");
        unmount();
      }
    });

    it("?listing= of the other language: the language is ignored, its copy marked; of the language asked: both hold", async () => {
      const { unmount } = await renderPage(two, ENGLISH.listingId, "fr", "fr");
      expect(rows()).toHaveLength(3);
      expect(choices()[0]).toHaveAttribute("aria-current", "true");
      // A link to « Français » would be ignored with the English copy in the address: it leaves it.
      expect(choices()[1]).toHaveAttribute("href", "/books/les-impatientes?language=fr");
      expect(choices()[2]).toHaveAttribute("href", `/books/les-impatientes?listing=${ENGLISH.listingId}&language=en`);
      expect(choices()[0]).toHaveAttribute("href", `/books/les-impatientes?listing=${ENGLISH.listingId}`);
      unmount();
      await renderPage(two, FRENCH.listingId, "fr", "fr");
      expect(rows()).toHaveLength(2);
      expect(rows()[0]).toHaveAttribute("data-marked");
    });

    it("in English", async () => {
      await renderPage({ ...two, offers: [ENGLISH, FRENCH, OTHER, UNKNOWN] }, null, "en");
      expect(choices("Language of the copies").map((a) => [a.textContent, a.getAttribute("aria-label")])).toEqual([
        ["All languages", null],
        ["English · 1", "English, 1 copy"],
        ["French · 2", "French, 2 copies"],
        ["Language not given · 1", "Language not given, 1 copy"],
      ]);
    });

    it("the choice is said politely to a screen reader: the language and its number of shops", async () => {
      const said = async (locale: "fr" | "en", asked?: string) => {
        const { unmount } = await renderPage({ ...two, offers: [ENGLISH, FRENCH, OTHER, UNKNOWN], shopsCount: 3 }, null, locale, asked);
        const region = document.querySelector("[data-slot=language-announcement]")!;
        expect(region).toHaveAttribute("aria-live", "polite");
        expect(region).toHaveClass("sr-only");
        const text = region.textContent;
        unmount();
        return text;
      };
      expect(await said("fr", "fr")).toBe("Français, 2 boutiques");
      expect(await said("fr", "en")).toBe("Anglais, 1 boutique");
      expect(await said("fr", "unknown")).toBe("Langue non précisée, 1 boutique");
      expect(await said("fr")).toBe("Toutes les langues, 3 boutiques");
      expect(await said("en", "fr")).toBe("French, 2 shops");
      expect(await said("en", "en")).toBe("English, 1 shop");
    });

    it("one language only: no choice, whatever the address asks", async () => {
      await renderPage({ ...book, language: "fr" }, null, "fr", "fr");
      expect(screen.queryByRole("navigation", { name: "Langue des exemplaires" })).toBeNull();
      expect(rows()).toHaveLength(3);
    });

    it("the structured data keeps every offer and the address without ?language=", async () => {
      await renderPage(two, null, "fr", "en");
      const data = JSON.parse(document.querySelector('script[type="application/ld+json"]')!.innerHTML) as { url: string; inLanguage: string[]; offers: { offerCount: number } };
      expect(data.url).toMatch(/\/fr\/books\/les-impatientes$/);
      expect(data.offers.offerCount).toBe(3);
      expect(data.inLanguage).toEqual(["en", "fr"]);
    });
  });

  it("no offer shows the empty state", async () => {
    await renderPage({ ...book, offers: [], shopsCount: 0, minPriceXaf: null, maxPriceXaf: null });
    expect(screen.getByText("Plus aucune boutique ne l'a pour l'instant.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voir les livres de Djaïli Amadou Amal" })).toBeInTheDocument();
    expect(rows()).toEqual([]);
    expect(document.querySelector("[data-slot=offers-count]")).toBeNull();
    expect(document.querySelector("[data-slot=glass-bar]")).toBeNull();
    expect(screen.queryAllByRole("button", { name: /^Garder/ })).toEqual([]);
    // No offer: the shelf and the cart are not read (the session is, for the view below).
    expect(readKeptIds).not.toHaveBeenCalled();
  });

  it("a signed-in reader opening a book with no offer records the view too (story 11-07, review 1)", async () => {
    const sendBeacon = vi.fn(() => true);
    vi.stubGlobal("navigator", { ...navigator, sendBeacon });
    try {
      getSessionUser.mockResolvedValue({ id: "u1", name: "Aïcha Ngono", email: "aicha@example.com", roles: ["READER"] });
      await renderPage({ ...book, offers: [], shopsCount: 0, minPriceXaf: null, maxPriceXaf: null });
      await waitFor(() => expect(sendBeacon).toHaveBeenCalledTimes(1));
      expect(sendBeacon).toHaveBeenCalledWith("/api/v1/me/views", expect.any(Blob));
      expect(readKeptIds).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("a signed-out visitor's book page records no view", async () => {
    const sendBeacon = vi.fn(() => true);
    vi.stubGlobal("navigator", { ...navigator, sendBeacon });
    try {
      await renderPage({ ...book, offers: [], shopsCount: 0, minPriceXaf: null, maxPriceXaf: null });
      expect(sendBeacon).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  describe("the listing in the address", () => {
    it("the listing in the address is marked and scrolled to", async () => {
      await renderPage(book, ESSOS.listingId);
      const marked = rows().filter((row) => row.hasAttribute("data-marked"));
      expect(marked).toHaveLength(1);
      expect(marked[0]).toHaveAttribute("id", `offre-${ESSOS.listingId}`);
      expect(within(marked[0]!).getByText("Celui que vous avez ouvert")).toBeInTheDocument();
      expect(marked[0]).toHaveClass("bg-accent-soft", "border-l-accent");
      expect(marked[0]).toHaveAttribute("aria-current", "true");
      expect(rows().filter((row) => row.hasAttribute("aria-current"))).toHaveLength(1);
      expect(scrollIntoView).toHaveBeenCalledOnce();
      expect(redirect).not.toHaveBeenCalled();
    });

    it("an upper-case id in the address marks the same offer", async () => {
      const lettered = { ...ESSOS, listingId: "8b0c7d7e-1c1f-4f63-9a43-1f0f3a4b5c6d" };
      await renderPage({ ...book, offers: [FEUILLETS, lettered, PAGE] }, lettered.listingId.toUpperCase());
      expect(rows().filter((row) => row.hasAttribute("data-marked")).map((row) => row.id)).toEqual([`offre-${lettered.listingId}`]);
    });

    it("a withdrawn, sold-out or another book's copy: the book as usual, nothing marked, the address kept", async () => {
      for (const listing of [id(99), "not-a-uuid", [id(99), ESSOS.listingId]]) {
        const view = await renderPage(book, listing);
        expect(rows()).toHaveLength(3);
        expect(rows().some((row) => row.hasAttribute("data-marked"))).toBe(false);
        expect(screen.queryByText("Celui que vous avez ouvert")).toBeNull();
        expect(rows().some((row) => row.hasAttribute("aria-current"))).toBe(false);
        view.unmount();
      }
      expect(scrollIntoView).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    });
  });

  it("an offer's drawer: its photos, condition, explanation, description and edition", async () => {
    const edition = { publisher: "J’ai lu", format: "POCHE" as const, publishedYear: 2022 };
    await renderPage({ ...book, offers: [{ ...FEUILLETS, edition }, ESSOS], publisher: null, publishedYear: null, format: null, pages: null, isbn: null });
    await userEvent.click(within(rows()[0]!).getByRole("button", { name: /^L’exemplaire\s*L’exemplaire de Feuillets, Bon état/ }));
    const drawer = await screen.findByRole("dialog", { name: "L’exemplaire" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "drawer");
    expect(within(drawer).getByText("Feuillets · Akwa, Douala")).toBeInTheDocument();
    // The main photo large, the others as thumbnails (story 15-02).
    expect(drawer.querySelector("[data-slot=copy-photo-main]")).toHaveAttribute("src", FEUILLETS.photos[0]);
    const list = within(drawer).getByRole("list", { name: "Photos de l'exemplaire" });
    expect(within(list).getAllByRole("img").map((img) => img.getAttribute("src"))).toEqual(FEUILLETS.photos.slice(1));
    expect(within(drawer).getByText("Ce que veut dire « Bon état » :")).toBeInTheDocument();
    expect(within(drawer).getByText(messages.book.conditionText.GOOD)).toBeInTheDocument();
    expect(within(drawer).getByText("Le mot de la boutique")).toBeInTheDocument();
    expect(within(drawer).getByText(/Coin inférieur corné/)).toBeInTheDocument();
    expect(within(drawer).getByText("J’ai lu · poche · 2022")).toBeInTheDocument();
    expect(within(drawer).getByRole("link", { name: "Voir la boutique" })).toHaveAttribute("href", "/stores/feuillets");
  });

  it("an offer without photo: its generated cover, « sans photo »", async () => {
    await renderPage({ ...book, offers: [ESSOS], shopsCount: 1, minPriceXaf: 4500, maxPriceXaf: 4500 });
    expect(rows()[0]!.querySelector("[data-cover=generated]")).not.toBeNull();
    expect(within(rows()[0]!).getByText("· sans photo")).toBeInTheDocument();
    // The header too: the cheapest offer has no photo.
    expect(document.querySelector("[data-slot=book-stand] [data-cover=generated]")).not.toBeNull();
  });

  it("the header shows the cheapest offer's main photo; the computer's row its photos, each opening the viewer", async () => {
    await renderPage(book);
    const stand = document.querySelector<HTMLElement>("[data-slot=book-stand]")!;
    expect(within(stand).getByRole("img", { name: "Photo de l'exemplaire, publiée par Feuillets" })).toHaveAttribute("src", FEUILLETS.photos[0]);
    const row = rows()[0]!;
    expect(within(row).getByText("3 photos")).toBeInTheDocument();
    await userEvent.click(within(row).getByRole("button", { name: "Voir la photo 3 sur 3" }));
    const viewer = await screen.findByRole("dialog", { name: "L’exemplaire" });
    const shown = viewer.querySelector<HTMLElement>("[data-slot=book-stand]")!;
    expect(within(shown).getByRole("img")).toHaveAttribute("src", FEUILLETS.photos[2]);
    expect(within(shown).getByText("3/3")).toBeInTheDocument();
  });

  describe("the edition's cover (story 15-01)", () => {
    const COVER = "https://res.cloudinary.com/binah/image/upload/c_limit,h_1600,w_1600/e_improve/f_auto,q_auto/v1/binah-shelf/covers/9782490155111";
    const EDITION = "55555555-5555-4555-8555-555555555555";
    const covered = { ...book, picture: COVER, coverCredit: { editionId: EDITION, openLibraryUrl: "https://openlibrary.org/isbn/9782490155111" } };

    it("the header shows the cover, credited « Couverture : Open Library » to openlibrary.org; the offers keep their own photos first", async () => {
      await renderPage({ ...covered, offers: [{ ...FEUILLETS, photos: [...FEUILLETS.photos, COVER], coverIncluded: true }, ESSOS, PAGE] });
      const stand = document.querySelector<HTMLElement>("[data-slot=book-stand]")!;
      expect(within(stand).getByRole("img", { name: "Couverture de « Les Impatientes »" })).toHaveAttribute("src", COVER);
      const credit = screen.getByRole("link", { name: "Couverture : Open Library" });
      expect(credit).toHaveAttribute("href", "https://openlibrary.org/isbn/9782490155111");
      expect(credit).toHaveAttribute("rel", expect.stringContaining("noopener"));
      // The offer: its photos in the API's order, the kept cover last; no « Photo de l'édition » label.
      expect(within(rows()[0]!).getByText("4 photos")).toBeInTheDocument();
      expect(document.body).not.toHaveTextContent(/Photo de l'édition/);
      // A reader: no removal.
      expect(screen.queryByRole("button", { name: "Retirer cette couverture" })).not.toBeInTheDocument();
    });

    it("an offer whose only picture is the kept cover names it the book's cover, never the copy's photo (review P2-4)", async () => {
      await renderPage({ ...covered, offers: [{ ...FEUILLETS, photos: [COVER], coverIncluded: true }, ESSOS, PAGE] });
      const row = rows()[0]!;
      expect(within(row).getByRole("img", { name: "Couverture de « Les Impatientes »" })).toHaveAttribute("src", COVER);
      expect(within(row).queryByRole("img", { name: "Photo de l'exemplaire, publiée par Feuillets" })).not.toBeInTheDocument();
    });

    it("no cover: no credit, the cheapest offer's photo", async () => {
      await renderPage({ ...book, picture: FEUILLETS.photos[0]!, coverCredit: null });
      expect(screen.queryByRole("link", { name: "Couverture : Open Library" })).not.toBeInTheDocument();
      const stand = document.querySelector<HTMLElement>("[data-slot=book-stand]")!;
      expect(within(stand).getByRole("img", { name: "Photo de l'exemplaire, publiée par Feuillets" })).toHaveAttribute("src", FEUILLETS.photos[0]);
    });

    it("an admin removes it after confirming: DELETE /v1/admin/editions/{id}/cover", async () => {
      getSessionUser.mockResolvedValue({ id: id(90), name: "Admin", email: "admin@example.com", role: "ADMIN", emailVerified: true });
      fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
      await renderPage(covered);
      await userEvent.click(screen.getByRole("button", { name: "Retirer cette couverture" }));
      const dialog = await screen.findByRole("alertdialog", { name: "Retirer cette couverture ?" });
      expect(fetchMock).not.toHaveBeenCalled();
      await userEvent.click(within(dialog).getByRole("button", { name: "Retirer" }));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(`/api/v1/admin/editions/${EDITION}/cover`, expect.objectContaining({ method: "DELETE" })));
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Couverture retirée."));
    });

    it("an admin without the second factor: « Ouvrez le guichet (/admin)… », the cover kept (story 10-07, review 2)", async () => {
      getSessionUser.mockResolvedValue({ id: id(92), name: "Admin", email: "admin@example.com", role: "ADMIN", emailVerified: true });
      fetchMock.mockResolvedValue(Response.json({ error: { code: "SECOND_FACTOR_REQUIRED", message: "…" } }, { status: 403 }));
      await renderPage(covered);
      await userEvent.click(screen.getByRole("button", { name: "Retirer cette couverture" }));
      const dialog = await screen.findByRole("alertdialog", { name: "Retirer cette couverture ?" });
      await userEvent.click(within(dialog).getByRole("button", { name: "Retirer" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ouvrez le guichet (/admin) pour saisir votre code, puis réessayez."));
      expect(toast.success).not.toHaveBeenCalled();
    });

    it("an admin whose session ended (the guichet's 404): the page is read again, never « removal failed » (story 10-07, review 3)", async () => {
      getSessionUser.mockResolvedValue({ id: id(93), name: "Admin", email: "admin@example.com", role: "ADMIN", emailVerified: true });
      fetchMock.mockImplementation(async () => Response.json({ error: { code: "NOT_FOUND", message: "…" } }, { status: 404 }));
      refresh.mockClear();
      await renderPage(covered);
      await userEvent.click(screen.getByRole("button", { name: "Retirer cette couverture" }));
      const dialog = await screen.findByRole("alertdialog", { name: "Retirer cette couverture ?" });
      await userEvent.click(within(dialog).getByRole("button", { name: "Retirer" }));
      await waitFor(() => expect(refresh).toHaveBeenCalled());
      expect(toast.error).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();
    });

    it("an admin whose address is not confirmed: no removal", async () => {
      getSessionUser.mockResolvedValue({ id: id(91), name: "Admin", email: "admin@example.com", role: "ADMIN", emailVerified: false });
      await renderPage(covered);
      expect(screen.getByRole("link", { name: "Couverture : Open Library" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Retirer cette couverture" })).not.toBeInTheDocument();
    });
  });

  it("« Ce que veut dire » explains the condition (computer)", async () => {
    await renderPage(book);
    await userEvent.click(within(rows()[1]!).getByRole("button", { name: "Ce que veut dire « Très bon état »" }));
    const dialog = await screen.findByRole("dialog", { name: "Ce que veut dire « Très bon état »" });
    expect(within(dialog).getByText(messages.book.conditionText.VERY_GOOD)).toBeInTheDocument();
  });

  describe("editions (story 04-01)", () => {
    it("offers of several editions: each its label, and no edition details", async () => {
      const poche = { publisher: "J’ai lu", format: "POCHE" as const, publishedYear: 2022 };
      const broche = { publisher: "Emmanuelle Collas", format: "BROCHE" as const, publishedYear: 2020, isbn: "9782490155111" };
      await renderPage({
        ...book,
        offers: [{ ...FEUILLETS, edition: poche }, { ...PAGE, edition: broche }],
        isbn: null,
        publisher: null,
        publishedYear: null,
        format: null,
        pages: null,
      });
      expect(within(rows()[0]!).getByText("J’ai lu · poche · 2022")).toBeInTheDocument();
      expect(within(rows()[1]!).getByText("Emmanuelle Collas · broché · 2020 · ISBN 9782490155111")).toBeInTheDocument();
      expect(document.querySelector("[data-slot=book-details]")).toBeNull();
      expect(screen.queryByRole("button", { name: /Le livre/ })).toBeNull();
    });

    it("one edition: its details under the cover, no label on the rows", async () => {
      await renderPage(book);
      expect(document.querySelector("[data-slot=edition-label]")).toBeNull();
      const details = document.querySelector<HTMLElement>("[data-slot=book-details]")!;
      expect(within(details).getByText("Emmanuelle Collas")).toBeInTheDocument();
      expect(within(details).getByText("240")).toBeInTheDocument();
      expect(within(details).getByText("Broché")).toBeInTheDocument();
      expect(within(details).getByText("9782490155111")).toBeInTheDocument();
      // The language is a tag of the header, not a detail.
      expect(within(details).queryByText("Langue")).toBeNull();
    });

    it("missing details are left out", async () => {
      await renderPage({ ...book, publisher: null, pages: null, publishedYear: 2020, format: null, isbn: null, summary: null });
      const details = document.querySelector<HTMLElement>("[data-slot=book-details]")!;
      expect(within(details).queryByText("Éditeur")).toBeNull();
      expect(within(details).queryByText("Pages")).toBeNull();
      expect(within(details).getByText("Année")).toBeInTheDocument();
      expect(document.body.textContent).not.toMatch(/\[nombre\]|\[ISBN|null|undefined/);
      expect(screen.queryByRole("button", { name: /Résumé/ })).toBeNull();
    });
  });

  it("a translated summary shows with its label and lang, one tap from the original (story 12-06)", async () => {
    const original = book.summary!.original;
    await renderPage({ ...book, summary: { value: `[en] ${original}`, original, sourceLang: "fr", lang: "en", status: "translated" } });
    const shown = screen.getAllByText(`[en] ${original}`)[0]!;
    expect(shown).toHaveAttribute("lang", "en");
    const block = shown.parentElement!;
    expect(block).toHaveTextContent("Traduit automatiquement · Voir l’original");
    await userEvent.click(within(block).getByRole("button", { name: "Voir l’original" }));
    expect(within(block).getByText(original)).toHaveAttribute("lang", "fr");
    // The phone's « Résumé » row: its teaser carries the shown language too (review 2).
    const rows = document.querySelector<HTMLElement>("[data-slot=book-rows]")!;
    expect(rows.querySelector("[lang]")).toHaveAttribute("lang", "en");
  });

  it("the phone's rows open drawers: « Résumé », « Le livre »", async () => {
    const open = async (row: RegExp, name: string) => {
      const view = await renderPage(book);
      const sheetRows = document.querySelector<HTMLElement>("[data-slot=book-rows]")!;
      await userEvent.click(within(sheetRows).getByRole("button", { name: row }));
      const drawer = await screen.findByRole("dialog", { name });
      expect(drawer).toHaveAttribute("data-overlay-mode", "drawer");
      return { drawer, view };
    };
    let { drawer, view } = await open(/Résumé/, "Résumé");
    expect(within(drawer).getByText(book.summary!.value)).toBeInTheDocument();
    view.unmount();
    ({ drawer, view } = await open(/Le livre/, "Le livre"));
    expect(within(drawer).getByText("Emmanuelle Collas")).toBeInTheDocument();
    expect(within(drawer).getByRole("button", { name: "Compris" })).toBeInTheDocument();
    view.unmount();
    // The row's name is short: the summary's teaser; the edition, its pages apart.
    const view3 = await renderPage(book);
    const sheetRows = view3.container.querySelector<HTMLElement>("[data-slot=book-rows]")!;
    expect(within(sheetRows).getByRole("button", { name: /Résumé/ })).toHaveAccessibleName(/^Résumé\s?Trois femmes du Sahel, trois destins liés par le mariage…/);
    expect(within(sheetRows).getByRole("button", { name: /Le livre/ })).toHaveAccessibleName(/Emmanuelle Collas · 2020 · Broché\s?240 p\./);
  });

  it("the phone's bar sums the offers up and leads to them", async () => {
    await renderPage(book);
    const bar = document.querySelector<HTMLElement>("[data-slot=glass-bar]")!;
    expect(bar).toHaveClass("desktop:hidden");
    expect(within(bar).getByText("3 boutiques")).toBeInTheDocument();
    expect(within(bar).getByText(`3${RANGE_SPACE}800${RANGE_SPACE}–${RANGE_SPACE}7${RANGE_SPACE}500${RANGE_SPACE}F`, EXACT)).toBeInTheDocument();
    expect(bar).not.toHaveTextContent("dès");
    expect(within(bar).getByRole("link", { name: "Voir les offres" })).toHaveAttribute("href", "#ou-l-acheter");
    expect(document.getElementById("ou-l-acheter")).not.toBeNull();
  });

  it("a book with no genre or language (story 04-07): no tag, no rayon in the trail, no same-rayon rail", async () => {
    await renderPage({ ...book, rayon: null, language: null, publisher: null, pages: null, publishedYear: null, format: null, isbn: null, summary: null });
    expect(screen.getByRole("heading", { level: 1, name: book.title })).toBeInTheDocument();
    expect(screen.queryByText("Romans")).toBeNull();
    expect(screen.queryByText("Français")).toBeNull();
    expect(screen.queryByText("Langue")).toBeNull();
    expect(document.body.textContent).not.toMatch(/rayonNames|null|undefined/);
  });

  it("the same-rayon rail: one book card each, opening the book (story 04-10, A4); hidden when empty", async () => {
    const { unmount } = await renderPage(book);
    expect(screen.queryByRole("heading", { name: "Du même rayon" })).toBeNull();
    unmount();
    await renderPage({
      ...book,
      sameRayon: [{ slug: "munyal", title: "Munyal", author: "Djaïli Amadou Amal", photoUrl: null, photoIsCover: false, shopsCount: 2, minPriceXaf: 6000, matchedAlias: null, titleLanguage: null, languages: ["fr"] }],
    });
    const rail = screen.getByRole("list", { name: "Livres du même rayon" });
    const link = within(rail).getByRole("link");
    expect(link).toHaveAttribute("href", "/books/munyal");
    expect(link.querySelector("[data-slot=book-offers]")!.textContent!.replace(/\s+/g, " ")).toBe("2 boutiques · dès 6 000 F");
  });

  it("« Recevoir » drawer: two modes, the district grid with delay and fee, no carrier word (fr, en)", async () => {
    const handover: Offer["handover"] = {
      deliveryFromXaf: 1000,
      pickup: true,
      zones: [
        { position: 0, districts: ["Bastos", "Nlongkak"], restOfCity: false, city: "YAOUNDE", delay: "NEXT_DAY", feeXaf: 1000 },
        { position: 1, districts: [], restOfCity: true, city: "YAOUNDE", delay: "WITHIN_48H", feeXaf: 2000 },
      ],
      grid: {
        districts: [
          { district: "Bastos", city: "YAOUNDE", delay: "NEXT_DAY", feeXaf: 1000 },
          { district: "Nlongkak", city: "YAOUNDE", delay: "NEXT_DAY", feeXaf: 1000 },
        ],
        rests: [{ city: "YAOUNDE", delay: "WITHIN_48H", feeXaf: 2000 }],
      },
      pickupAddress: "Rue 1.234, Bastos",
      pickupNote: "à l’étage",
      pausedUntil: null,
    };
    const { unmount } = await renderPage({ ...book, offers: [{ ...PAGE, handover }, ESSOS], shopsCount: 2, minPriceXaf: 4500, maxPriceXaf: 7500 });
    expect(within(rows()[1]!).getByText("Retrait à la boutique")).toBeInTheDocument();
    const line = within(rows()[0]!).getByRole("button", { name: /^Recevoir : Livraison dès 1\s000\sF · Retrait gratuit/ });
    await userEvent.click(line);
    const drawer = await screen.findByRole("dialog", { name: "Recevoir le livre" });
    expect(within(drawer).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Livraison", "Retrait à la boutique"]);
    const modes = within(drawer).getAllByRole("listitem").map((item) => item.textContent?.replace(/\s+/g, " "));
    expect(modes).toEqual([
      expect.stringMatching(/^BastosDemain1 000.F$/),
      expect.stringMatching(/^NlongkakDemain1 000.F$/),
      expect.stringMatching(/^Autres quartiers de YaoundéSous 48 h2 000.F$/),
      "Retrait à la boutiqueRue 1.234, Bastos · à l’étageGratuit",
    ]);
    expect(document.body.textContent).not.toMatch(/livreur|partenaire|coursier/i);
    unmount();

    // The same drawer in English (`/en`).
    const { Receive } = await import("@/app/[locale]/(reader)/books/[slug]/receive");
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <Receive handover={handover} shop="Page 237" cityNames={{ YAOUNDE: "Yaoundé" }} />
      </NextIntlClientProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: /Delivery from 1,000\sFCFA/ }));
    const english = await screen.findByRole("dialog");
    expect(within(english).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Delivery", "Pickup at the shop"]);
    expect(within(english).getAllByRole("listitem").map((item) => item.textContent?.replace(/\s+/g, " "))).toEqual([
      // Prices in the English format of 12-03 (`useFormat`): « 1,000 FCFA ».
      expect.stringMatching(/^Bastos.*1,000.FCFA$/),
      expect.stringMatching(/^Nlongkak.*1,000.FCFA$/),
      expect.stringMatching(/^Other districts of Yaoundé.*2,000.FCFA$/),
      expect.stringMatching(/^Pickup at the shop.*Free$/),
    ]);
    expect(document.body.textContent).not.toMatch(/deliverer|partner|courier/i);
  });

  it("a district delivered for nothing reads « Gratuit », and the line « Livraison gratuite selon le quartier », never « 0 F » (review round 1, P3)", async () => {
    const { Receive } = await import("@/app/[locale]/(reader)/books/[slug]/receive");
    const handover: Offer["handover"] = {
      deliveryFromXaf: 0,
      pickup: true,
      zones: [
        { position: 0, districts: ["Bastos"], restOfCity: false, city: "YAOUNDE", delay: "SAME_DAY", feeXaf: 0 },
        { position: 1, districts: [], restOfCity: true, city: "YAOUNDE", delay: "WITHIN_48H", feeXaf: 2000 },
      ],
      grid: { districts: [{ district: "Bastos", city: "YAOUNDE", delay: "SAME_DAY", feeXaf: 0 }], rests: [{ city: "YAOUNDE", delay: "WITHIN_48H", feeXaf: 2000 }] },
      pickupAddress: null,
      pickupNote: null,
      pausedUntil: null,
    };
    render(
      <NextIntlClientProvider locale="fr" messages={messages}>
        <Receive handover={handover} shop="Page 237" cityNames={{ YAOUNDE: "Yaoundé" }} />
      </NextIntlClientProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: /^Recevoir : Livraison gratuite selon le quartier · Retrait gratuit/ }));
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getAllByRole("listitem").map((item) => item.textContent?.replace(/\s+/g, " "))).toEqual([
      "BastosAujourd’huiGratuit",
      expect.stringMatching(/^Autres quartiers de YaoundéSous 48 h2 000.F$/),
      "Retrait à la boutiqueGratuit",
    ]);
    expect(document.body.textContent).not.toMatch(/\b0\sF/);
  });

  it("a shop whose only price is « Reste de Yaoundé »: the drawer reads « Tous les quartiers de Yaoundé » with its fee (review round 2, P3)", async () => {
    const { Receive } = await import("@/app/[locale]/(reader)/books/[slug]/receive");
    const handover: Offer["handover"] = {
      deliveryFromXaf: 2000,
      pickup: true,
      zones: [{ position: 0, districts: [], restOfCity: true, city: "YAOUNDE", delay: "WITHIN_48H", feeXaf: 2000 }],
      grid: { districts: [], rests: [{ city: "YAOUNDE", delay: "WITHIN_48H", feeXaf: 2000 }] },
      pickupAddress: null,
      pickupNote: null,
      pausedUntil: null,
    };
    render(
      <NextIntlClientProvider locale="fr" messages={messages}>
        <Receive handover={handover} shop="Page 237" cityNames={{ YAOUNDE: "Yaoundé" }} />
      </NextIntlClientProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: /^Recevoir/ }));
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getAllByRole("listitem").map((item) => item.textContent?.replace(/\s+/g, " "))).toEqual([
      expect.stringMatching(/^Tous les quartiers de YaoundéSous 48 h2 000.F$/),
      "Retrait à la boutiqueGratuit",
    ]);
    expect(within(drawer).queryByText(/Autres quartiers/)).toBeNull();
  });

  it("a shop delivering two cities that both have an « Akwa »: each drawer line says its city (review round 3, P3)", async () => {
    const { Receive } = await import("@/app/[locale]/(reader)/books/[slug]/receive");
    const handover: Offer["handover"] = {
      deliveryFromXaf: 1000,
      pickup: true,
      zones: [],
      grid: {
        districts: [
          { district: "Akwa", city: "DOUALA", delay: "WITHIN_48H", feeXaf: 3000 },
          { district: "Akwa", city: "YAOUNDE", delay: "NEXT_DAY", feeXaf: 1000 },
        ],
        rests: [],
      },
      pickupAddress: null,
      pickupNote: null,
      pausedUntil: null,
    };
    render(
      <NextIntlClientProvider locale="fr" messages={messages}>
        <Receive handover={handover} shop="Page 237" cityNames={{ YAOUNDE: "Yaoundé", DOUALA: "Douala" }} />
      </NextIntlClientProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: /^Recevoir/ }));
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getAllByRole("listitem").map((item) => item.textContent?.replace(/\s+/g, " "))).toEqual([
      expect.stringMatching(/^Akwa, DoualaSous 48 h3 000.F$/),
      expect.stringMatching(/^Akwa, YaoundéDemain1 000.F$/),
      "Retrait à la boutiqueGratuit",
    ]);
  });

  it("a shop's orders paused today: « Commandes en pause jusqu’au … » in place of « Recevoir »", async () => {
    const handover: Offer["handover"] = { deliveryFromXaf: 1000, pickup: true, zones: [], grid: { districts: [], rests: [] }, pickupAddress: null, pickupNote: null, pausedUntil: "2026-12-26" };
    await renderPage({ ...book, offers: [{ ...PAGE, handover }], shopsCount: 1, minPriceXaf: 7500, maxPriceXaf: 7500 });
    expect(within(rows()[0]!).getByText("Commandes en pause jusqu’au 26 déc.")).toBeInTheDocument();
    expect(within(rows()[0]!).queryByRole("button", { name: /^Recevoir/ })).toBeNull();
  });

  it("a shop's orders paused today: no « Ajouter au panier » on its offer, the other shops keep theirs", async () => {
    const handover: Offer["handover"] = { deliveryFromXaf: null, pickup: true, zones: [], grid: { districts: [], rests: [] }, pickupAddress: null, pickupNote: null, pausedUntil: "2026-12-26" };
    await renderPage({ ...book, offers: [FEUILLETS, { ...PAGE, handover }], shopsCount: 2, minPriceXaf: 3800, maxPriceXaf: 7500 });
    const [open, paused] = rows();
    expect(within(paused!).getByText("Commandes en pause jusqu’au 26 déc.")).toBeInTheDocument();
    expect(within(paused!).queryByRole("button", { name: /^Ajouter au panier/ })).toBeNull();
    expect(within(paused!).queryByText("Ajouter au panier")).toBeNull();
    expect(within(open!).getByRole("button", { name: /^Ajouter au panier l’exemplaire de Feuillets/ })).toBeInTheDocument();
  });

  it("renders the 404 page for an unknown book", async () => {
    await expect(renderPage(null)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalledOnce();
  });

  describe("one heart per offer (story 06-06)", () => {
    const READER = { id: "u1", name: "Aïcha Ngono", email: "aicha@example.com", roles: ["READER"] };
    const hearts = () => screen.getAllByRole("button", { name: /^Garder l’exemplaire de/ });

    it("a copy already in the cart: « Ajouter au panier » sends nothing (its quantity stays) and says so (story 07-02, review 1)", async () => {
      getSessionUser.mockResolvedValue(READER);
      readCartListingIds.mockResolvedValue(new Set([ESSOS.listingId]));
      await renderPage(book);
      const essos = rows().find((row) => within(row).queryByText("Les Bouquins d’Essos"))!;
      fireEvent.click(within(essos).getByRole("button", { name: /^Ajouter au panier l’exemplaire de Les Bouquins d’Essos/ }));
      expect(fetchMock).not.toHaveBeenCalled();
      expect(toast.info).toHaveBeenCalledWith("Ce livre est déjà dans votre panier.", expect.objectContaining({ action: expect.objectContaining({ label: "Voir" }) }));
      // Another offer, not in the cart: a put of 1 as before.
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ store: null, items: [], booksXaf: 0, count: 1, suggestions: [] }), { status: 200, headers: { "content-type": "application/json" } }));
      const other = rows().find((row) => row !== essos)!;
      fireEvent.click(within(other).getByRole("button", { name: /^Ajouter au panier/ }));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: "PUT", body: JSON.stringify({ quantity: 1 }) });
    });

    it.each([
      ["an offer's row", book, () => rows()[0]!],
      ["the phone's bar", { ...book, offers: [FEUILLETS], shopsCount: 1, maxPriceXaf: 3800 }, () => document.querySelector<HTMLElement>("[data-slot=glass-bar]")!],
    ])("story 15-15: another shop's cart, from %s: the window names the copy's language", async (_name, page, place) => {
      getSessionUser.mockResolvedValue(READER);
      const offers = page.offers.map((one) => ({ ...one, language: "en" }));
      await renderPage({ ...page, offers });
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: "CART_OTHER_SHOP", message: "x", details: { store: { slug: "page-237", name: "Page 237" } }, requestId: "r" } }), { status: 409, headers: { "content-type": "application/json" } }));
      fireEvent.click(within(place()).getByRole("button", { name: /^Ajouter au panier/ }));
      expect(await screen.findByRole("dialog")).toHaveTextContent("Les Impatientes (anglais)");
    });

    it("one heart per offer", async () => {
      await renderPage(book);
      expect(hearts()).toHaveLength(3);
      rows().forEach((row) => expect(within(row).getAllByRole("button", { name: /^Garder l’exemplaire de/ })).toHaveLength(1));
    });

    it("each heart and photo is named after its offer, so two offers of one shop differ", async () => {
      const second = offer(4, "Feuillets", 5200, { condition: "LIKE_NEW", store: FEUILLETS.store });
      await renderPage({ ...book, offers: [FEUILLETS, second, PAGE] });
      // The price's spaces are the formatter's no-break ones: compared as plain spaces.
      const plain = (name: string | null) => name?.replace(/\s/g, " ");
      expect(hearts().map((heart) => plain(heart.getAttribute("aria-label")))).toEqual([
        "Garder l’exemplaire de Feuillets, Bon état, 3 800 F",
        "Garder l’exemplaire de Feuillets, Comme neuf, 5 200 F",
        "Garder l’exemplaire de Page 237, Neuf, 7 500 F",
      ]);
      expect(within(rows()[0]!).getByRole("button", { name: /^Voir les photos de Feuillets, Bon état, 3\s800\sF$/ })).toBeInTheDocument();
      expect(within(rows()[1]!).getByRole("button", { name: /^L’exemplaire de Feuillets, Comme neuf, 5\s200\sF$/ })).toBeInTheDocument();
    });

    it("signed out: off, nothing asked of the shelf, a tap opens the sign-in back to this page", async () => {
      await renderPage(book, ESSOS.listingId);
      expect(readKeptIds).not.toHaveBeenCalled();
      for (const heart of hearts()) expect(heart).toHaveAttribute("aria-pressed", "false");
      fireEvent.click(hearts()[1]!);
      expect(fetchMock).not.toHaveBeenCalled();
      const target = new URL(push.mock.calls[0]![0] as string, "https://binah.test");
      expect(target.searchParams.get("modal")).toBe("login");
      expect(target.searchParams.get("next")).toMatch(/^\/books\/les-impatientes/);
    });

    it("signed in: each heart starts from the shelf, read once; a tap keeps that copy", async () => {
      getSessionUser.mockResolvedValue(READER);
      readKeptIds.mockResolvedValue(new Set([ESSOS.listingId]));
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 201 }));
      await renderPage(book);
      expect(readKeptIds).toHaveBeenCalledOnce();
      expect(hearts().map((heart) => heart.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
      fireEvent.click(hearts()[2]!);
      expect(hearts()[2]).toHaveAttribute("aria-pressed", "true");
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      expect(fetchMock.mock.calls[0]![0]).toBe(`/api/v1/shelf/${PAGE.listingId}`);
      expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: "PUT" });
      // Refused: back off, with a toast.
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
      fireEvent.click(hearts()[0]!);
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.shelf.errors.failed));
      expect(hearts()[0]).toHaveAttribute("aria-pressed", "false");
    });

    it("two quick taps: one request at a time, the last tap is what the server ends with", async () => {
      getSessionUser.mockResolvedValue(READER);
      let answerPut!: (res: Response) => void;
      fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (answerPut = resolve)));
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
      await renderPage(book);

      fireEvent.click(hearts()[0]!);
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: "PUT" });
      // Un-kept while the PUT is still on its way: no DELETE racing it.
      fireEvent.click(hearts()[0]!);
      expect(hearts()[0]).toHaveAttribute("aria-pressed", "false");
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // The PUT lands, then the DELETE goes: the server ends with the last tap.
      answerPut(new Response(null, { status: 201 }));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      expect(fetchMock.mock.calls[1]![1]).toMatchObject({ method: "DELETE" });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(hearts()[0]).toHaveAttribute("aria-pressed", "false");
      expect(toast.error).not.toHaveBeenCalled();
    });

    it("three quick taps back to on: the PUT in flight is enough, nothing more is sent", async () => {
      getSessionUser.mockResolvedValue(READER);
      let answerPut!: (res: Response) => void;
      fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (answerPut = resolve)));
      await renderPage(book);

      fireEvent.click(hearts()[0]!);
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      fireEvent.click(hearts()[0]!);
      fireEvent.click(hearts()[0]!);
      expect(hearts()[0]).toHaveAttribute("aria-pressed", "true");

      answerPut(new Response(null, { status: 201 }));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(hearts()[0]).toHaveAttribute("aria-pressed", "true");
    });
  });

  describe("other titles (story 15-03)", () => {
    const titles = [
      { id: id(901), title: "Houseboy", language: "en", linkedSlug: "houseboy", fullWeight: true, separates: false },
      { id: id(902), title: "Der Boy", language: "de", linkedSlug: null, fullWeight: false, separates: false },
    ];

    it("lists each title in the reader's words, a link to the linked book on sale, nothing to remove for a reader", async () => {
      await renderPage({ ...book, otherTitles: titles });
      const list = screen.getByRole("list", { name: "Autres titres du livre" });
      const lines = within(list).getAllByRole("listitem");
      expect(lines.map((line) => line.textContent)).toEqual(["Paru en anglais sous le titre Houseboy", "Paru en allemand sous le titre Der Boy"]);
      expect(within(lines[0]!).getByRole("link", { name: "Houseboy" })).toHaveAttribute("href", "/books/houseboy");
      expect(within(lines[1]!).queryByRole("link")).toBeNull();
      expect(screen.queryByRole("button", { name: "Retirer ce titre" })).toBeNull();
    });

    it("an admin removes a title after confirming: DELETE, then the page is read again", async () => {
      getSessionUser.mockResolvedValue({ id: "a1", name: "Admin", email: "admin@example.com", role: "ADMIN", emailVerified: true, locale: null });
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
      await renderPage({ ...book, otherTitles: titles.slice(0, 1) });
      await userEvent.setup().click(screen.getByRole("button", { name: "Retirer ce titre" }));
      expect(screen.getByText("Retirer « Houseboy » ?")).toBeInTheDocument();
      const dialog = screen.getByRole("alertdialog");
      await userEvent.setup().click(within(dialog).getByRole("button", { name: "Retirer ce titre" }));
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Titre retiré."));
      expect(fetchMock).toHaveBeenCalledWith(`/api/v1/admin/title-aliases/${id(901)}`, expect.objectContaining({ method: "DELETE" }));
    });

    it("story 15-12: removing the book's own other title says it becomes a book of its own again", async () => {
      getSessionUser.mockResolvedValue({ id: "a1", name: "Admin", email: "admin@example.com", role: "ADMIN", emailVerified: true, locale: null });
      await renderPage({ ...book, otherTitles: [{ ...titles[0]!, separates: true }] });
      await userEvent.setup().click(screen.getByRole("button", { name: "Retirer ce titre" }));
      expect(screen.getByRole("alertdialog")).toHaveTextContent("« Houseboy » redeviendra un livre à part, avec ses propres exemplaires. Vous seul pourrez réunir ces deux titres.");
    });

    it("an admin past the second factor's 12 hours is told to open the guichet, never « Titre retiré » (story 10-07, review 1)", async () => {
      getSessionUser.mockResolvedValue({ id: "a1", name: "Admin", email: "admin@example.com", role: "ADMIN", emailVerified: true, locale: null });
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: "SECOND_FACTOR_REQUIRED", message: "…" } }), { status: 403, headers: { "content-type": "application/json" } }),
      );
      await renderPage({ ...book, otherTitles: titles.slice(0, 1) });
      await userEvent.setup().click(screen.getByRole("button", { name: "Retirer ce titre" }));
      await userEvent.setup().click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Retirer ce titre" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ouvrez le guichet (/admin) pour saisir votre code, puis réessayez."));
      expect(toast.success).not.toHaveBeenCalled();
    });

    it("story 15-16: the page gives an admin « Réunir avec un autre titre » on a book that can be joined, never a reader", async () => {
      const button = { name: "Réunir avec un autre titre" };
      await renderPage({ ...book, joinable: true });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.queryByRole("button", button)).toBeNull();
      cleanup();

      getSessionUser.mockResolvedValue({ id: "a1", name: "Admin", email: "admin@example.com", role: "ADMIN", emailVerified: true, locale: null });
      await renderPage({ ...book, joinable: true });
      expect(await screen.findByRole("button", button)).toBeInTheDocument();
      cleanup();

      await renderPage({ ...book, joinable: false });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.queryByRole("button", button)).toBeNull();
    });

    it("no other title: no list", async () => {
      await renderPage(book);
      expect(screen.queryByRole("list", { name: "Autres titres du livre" })).toBeNull();
    });
  });
});
