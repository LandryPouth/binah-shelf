import type { CopyResults, PublicStore, PublicStoreList, SearchItem } from "@binah/openapi-client";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
const notFound = vi.fn(() => {
  throw new Error("NEXT_HTTP_ERROR_FALLBACK;404");
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }), notFound: () => notFound() }));
vi.mock("next-intl/server", () => ({
  getLocale: async () => "fr",
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "stores" }),
}));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

/** The API's answers, by path, and every query asked. */
type Answer = { status: number; data?: unknown };
const answers: Record<string, Answer> = {};
const asked: Array<{ path: string; query?: Record<string, unknown> }> = [];
const client = {
  GET: async (path: string, init?: { params?: { query?: Record<string, unknown> } }) => {
    asked.push({ path, query: init?.params?.query });
    const answer = answers[path]!;
    return { data: answer.data, response: new Response(null, { status: answer.status }) };
  },
};
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));

/** The shop's shelf reads its copies (`/v1/search/copies?store=`, story 04-10): its calls, and what it answers. */
type From = number | { after: string };
type SearchCall = { q: string | null; from: From; store: string | null };
const searches: SearchCall[] = [];
let searchAnswer: (call: SearchCall) => Promise<CopyResults>;
vi.mock("@/lib/search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/search")>()),
  shopCopies: (q: string | null, from: From, _client: unknown, options: { filters: { store: string | null } }) => {
    const call = { q, from, store: options.filters.store };
    searches.push(call);
    return searchAnswer(call);
  },
}));

const { default: StoresPage, generateMetadata: storesMetadata } = await import("@/app/[locale]/(reader)/stores/page");
const { default: StorePage, generateMetadata: storeMetadata } = await import("@/app/[locale]/(reader)/stores/[slug]/page");

const item = (n: number, title = `Livre ${n}`): SearchItem => ({
  listingId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  book: { slug: `livre-${n}`, title, author: "Auteur" },
  store: { slug: "page-237", name: "Page 237", district: "Bastos" },
  condition: "GOOD",
  photoUrl: null,
  photoIsCover: false,
  priceXaf: 1000 + n,
});
/** Page `number` of a shelf of `total` copies, 24 a page as the search answers. */
const page = (number: number, total: number, first = 1): CopyResults => ({
  query: null,
  page: number,
  pageSize: 24,
  total,
  next: number * 24 < total ? `after-${number}` : null,
  items: Array.from({ length: Math.max(0, Math.min(24, total - (number - 1) * 24)) }, (_, i) => item(first + (number - 1) * 24 + i)),
});

const LIST: PublicStoreList = {
  items: [
    { slug: "ango", name: "Ango", city: "YAOUNDE", district: "Bastos", tagline: null, specialities: ["SCOLAIRE", "JEUNESSE"], inStock: 25, conditions: ["NEW", "USED"] },
    { slug: "bastos-livres", name: "Bastos Livres", city: "YAOUNDE", district: "Essos", tagline: null, specialities: [], inStock: 1, conditions: ["NEW"] },
    { slug: "comptoir-akwa", name: "Comptoir d'Akwa", city: "DOUALA", district: "Akwa", tagline: null, specialities: [], inStock: 0, conditions: [] },
  ],
  cities: [
    { city: "YAOUNDE", count: 2 },
    { city: "DOUALA", count: 1 },
  ],
};

/** A shop's words as a French reader reads them, written in French (story 12-06). */
const asWritten = (text: string) => ({ value: text, original: text, sourceLang: "fr", lang: "fr", status: "same-language" as const });

const STORE: PublicStore = {
  slug: "page-237",
  name: "Page 237",
  city: "YAOUNDE",
  district: "Bastos",
  tagline: asWritten("Littérature africaine, jeunesse et nouveautés, à Bastos depuis 2016."),
  address: "Rue 1.839, en face de la pharmacie",
  about: null,
  hours: null,
  specialities: ["LITTERATURE_AFRICAINE"],
  activityType: "SHOP_WITH_PREMISES",
  since: "2026-11-01",
  inStock: 25,
  usedInStock: 6,
};

const params = (slug: string) => ({ params: Promise.resolve({ slug }) });
const search = (query: Record<string, string>) => ({ searchParams: Promise.resolve(query) });

beforeEach(() => {
  for (const key of Object.keys(answers)) delete answers[key];
  asked.length = 0;
  searches.length = 0;
  notFound.mockClear();
  refresh.mockReset();
  searchAnswer = async ({ from }) => (from === 1 ? page(1, 25) : page(2, 25));
});

describe("/stores", () => {
  it("lists approved shops with city counts", async () => {
    answers["/v1/stores"] = { status: 200, data: LIST };
    renderWithIntl(await StoresPage(search({})));
    expect(screen.getByRole("heading", { level: 1, name: "Les libraires" })).toBeInTheDocument();
    expect(screen.getByText("3 boutiques vérifiées")).toBeInTheDocument();

    const chips = within(screen.getByRole("navigation", { name: "Filtrer les boutiques" })).getAllByRole("link");
    expect(chips.map((chip) => chip.textContent)).toEqual(["Toutes", "Yaoundé · 2", "Douala · 1", "Neuf", "Occasion", "Scolaire"]);
    expect(chips[0]).toHaveAttribute("aria-current", "true");

    const shops = within(screen.getByRole("region", { name: "Les boutiques" })).getAllByRole("link");
    expect(shops.map((shop) => shop.getAttribute("href"))).toEqual(["/stores/ango", "/stores/bastos-livres", "/stores/comptoir-akwa"]);
    expect(shops[0]).toHaveTextContent("Bastos, Yaoundé");
    expect(shops[0]).toHaveTextContent("Scolaire · Jeunesse");
    expect(shops[0]).toHaveTextContent("25 livres");
    expect(shops[0]).toHaveTextContent("Boutique vérifiée");
    expect(shops[1]).toHaveTextContent("1 livre");
    expect(shops[2]).toHaveTextContent("Pas encore de livres");
    // Only true figures: no followers, delivery modes or delays.
    expect(screen.queryByText(/abonnés|Prépare|Livraison/)).toBeNull();

    // The call to booksellers: no rate since story 08-03 (the reader pays the service fee).
    const call = screen.getByRole("region", { name: "Vous tenez une librairie ou un stand ?" });
    expect(call).toHaveTextContent("publication gratuite, sans abonnement.");
    expect(call).not.toHaveTextContent(/%/);
    expect(within(call).getByRole("link", { name: "Vendre sur Binah Shelf" })).toHaveAttribute("href", "/sell");

    expect(asked).toEqual([{ path: "/v1/stores", query: {} }]);
    expect(await storesMetadata()).toMatchObject({ title: "Les libraires", alternates: { canonical: "http://localhost:3000/fr/stores" } });
  });

  it("the eyebrow counts every approved shop without a filter, and names the filters with one", async () => {
    answers["/v1/stores"] = { status: 200, data: { ...LIST, items: [LIST.items[2]!] } };
    renderWithIntl(await StoresPage(search({ city: "DOUALA", speciality: "SCOLAIRE" })));
    expect(screen.getByText("1 boutique vérifiée à Douala · Scolaire")).toBeInTheDocument();
  });

  it("filter kept in the URL", async () => {
    answers["/v1/stores"] = { status: 200, data: { ...LIST, items: [LIST.items[0]!] } };
    // An edited link's unknown values are dropped, never sent.
    renderWithIntl(await StoresPage(search({ condition: "USED", city: "PARIS", speciality: "POLAR" })));
    expect(asked).toEqual([{ path: "/v1/stores", query: { condition: "USED" } }]);
    // The eyebrow says what it counts: the shops these filters keep, not every shop.
    expect(screen.getByText("1 boutique vérifiée · Occasion")).toBeInTheDocument();
    const nav = within(screen.getByRole("navigation", { name: "Filtrer les boutiques" }));
    expect(nav.getByRole("link", { name: "Occasion" })).toHaveAttribute("aria-current", "true");
    // Tapping it again clears it; « Toutes » clears everything.
    expect(nav.getByRole("link", { name: "Occasion" })).toHaveAttribute("href", "/stores");
    expect(nav.getByRole("link", { name: "Toutes" })).not.toHaveAttribute("aria-current");
    // Another filter adds to it.
    expect(nav.getByRole("link", { name: "Yaoundé · 2" })).toHaveAttribute("href", "/stores?city=YAOUNDE&condition=USED");
    expect(nav.getByRole("link", { name: "Scolaire" })).toHaveAttribute("href", "/stores?condition=USED&speciality=SCOLAIRE");
    // « Neuf » replaces « Occasion »: a condition at a time.
    expect(nav.getByRole("link", { name: "Neuf" })).toHaveAttribute("href", "/stores?condition=NEW");
  });

  it("no shop for the filters: the empty state, and the way back to all", async () => {
    answers["/v1/stores"] = { status: 200, data: { items: [], cities: [] } };
    renderWithIntl(await StoresPage(search({ city: "DOUALA" })));
    expect(screen.getByText("Aucune boutique vérifiée à Douala")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Aucune boutique ici pour l’instant." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voir toutes les boutiques" })).toHaveAttribute("href", "/stores");
    // The chosen city stays a chip, at 0, to clear it.
    expect(screen.getByRole("link", { name: "Douala · 0" })).toHaveAttribute("href", "/stores");
  });

  it("the API down: the error state, whose retry asks again", async () => {
    answers["/v1/stores"] = { status: 503 };
    renderWithIntl(await StoresPage(search({})));
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(refresh).toHaveBeenCalledOnce();
  });
});

describe("/stores/[slug]", () => {
  /** A search answer the test releases when it wants. */
  function deferred() {
    let release!: (value: CopyResults) => void;
    const promise = new Promise<CopyResults>((resolve) => (release = resolve));
    return { promise, release };
  }
  const shelfList = () => screen.getByRole("list", { name: "Les livres de Page 237" });
  const typeInShop = async (value: string) => {
    fireEvent.change(screen.getByRole("searchbox", { name: "Chercher dans la boutique" }), { target: { value } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });
  };

  it("clearing the field while a search is on its way brings back the whole shelf, whatever that search answers", async () => {
    answers["/v1/stores/{slug}"] = { status: 200, data: STORE };
    const abc = deferred();
    searchAnswer = async ({ q }) => (q === "abc" ? abc.promise : page(1, 25));
    renderWithIntl(await StorePage(params("page-237")));
    vi.useFakeTimers();
    try {
      await typeInShop("abc");
      expect(searches.at(-1)).toMatchObject({ q: "abc" });
      await typeInShop("");
      await act(async () => {
        abc.release({ ...page(1, 2, 100), query: "abc" });
        await vi.advanceTimersByTimeAsync(0);
      });
    } finally {
      vi.useRealTimers();
    }
    expect(within(shelfList()).getAllByRole("link")).toHaveLength(20);
    expect(shelfList()).toHaveAttribute("aria-busy", "false");
  });

  it("clearing the field during a second search leaves the shelf usable, never busy for good", async () => {
    answers["/v1/stores/{slug}"] = { status: 200, data: STORE };
    const abcd = deferred();
    searchAnswer = async ({ q }) => (q === "abc" ? { ...page(1, 2, 100), query: "abc" } : q === "abcd" ? abcd.promise : page(1, 25));
    renderWithIntl(await StorePage(params("page-237")));
    vi.useFakeTimers();
    try {
      await typeInShop("abc");
      expect(within(shelfList()).getAllByRole("link")).toHaveLength(2);
      await typeInShop("abcd");
      expect(shelfList()).toHaveAttribute("aria-busy", "true");
      await typeInShop("");
      await act(async () => {
        abcd.release({ ...page(1, 1, 200), query: "abcd" });
        await vi.advanceTimersByTimeAsync(0);
      });
    } finally {
      vi.useRealTimers();
    }
    expect(shelfList()).toHaveAttribute("aria-busy", "false");
    expect(within(shelfList()).getAllByRole("link")).toHaveLength(20);
    const more = screen.getByRole("button", { name: "Afficher 5 livres de plus" });
    expect(more).not.toHaveAttribute("aria-disabled");
  });

  it("the shop's search field has no native clear or decoration buttons", async () => {
    answers["/v1/stores/{slug}"] = { status: 200, data: STORE };
    renderWithIntl(await StorePage(params("page-237")));
    const field = screen.getByRole("searchbox", { name: "Chercher dans la boutique" });
    expect(field).toHaveClass("[&::-webkit-search-cancel-button]:appearance-none", "[&::-webkit-search-decoration]:appearance-none");
  });

  it("copies counted in stock but none come back from the search: the empty shelf of board Etats, never an empty list", async () => {
    answers["/v1/stores/{slug}"] = { status: 200, data: STORE };
    searchAnswer = async () => page(1, 0);
    renderWithIntl(await StorePage(params("page-237")));
    expect(screen.getByRole("heading", { name: "Pas encore de livres en rayon." })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Les livres de Page 237" })).toBeNull();
  });

  it("shop page, more and in-shop search", async () => {
    answers["/v1/stores/{slug}"] = { status: 200, data: STORE };
    renderWithIntl(await StorePage(params("page-237")));
    expect(screen.getByRole("heading", { level: 1, name: "Page 237" })).toBeInTheDocument();
    expect(screen.getByText("Boutique vérifiée")).toBeInTheDocument();
    expect(screen.getByText("Librairie · Bastos, Yaoundé · sur Binah Shelf depuis novembre 2026")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Partager la boutique" })).toBeInTheDocument();
    expect(screen.getByText("25 livres")).toBeInTheDocument();
    expect(screen.getByText("dont 6 d’occasion")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "À propos" }).parentElement).toHaveTextContent(STORE.tagline!.value);
    expect(screen.getByRole("heading", { name: "Retrait à la boutique" }).parentElement).toHaveTextContent(STORE.address!);
    // Not shown for lack of data: follow and clips (Phase 2), delivery and prices (epic 07), hours (03-07: none written yet).
    expect(screen.queryByText(/Suivre|clips|Livraison|Préparation|Horaires|Lun – Ven/)).toBeNull();

    // The shop's copies come from the search with its filter: 20 of the first 24, then 5 more.
    expect(searches).toEqual([{ q: null, from: 1, store: "page-237" }]);
    const grid = () => within(screen.getByRole("list", { name: "Les livres de Page 237" }));
    expect(grid().getAllByRole("link")).toHaveLength(20);
    fireEvent.click(screen.getByRole("button", { name: "Afficher 5 livres de plus" }));
    await waitFor(() => expect(grid().getAllByRole("link")).toHaveLength(25));
    expect(searches.at(-1)).toEqual({ q: null, from: { after: "after-1" }, store: "page-237" });
    expect(screen.queryByRole("button", { name: /de plus/ })).toBeNull();

    // « Chercher dans la boutique » narrows them, still within the shop.
    searchAnswer = async () => ({ ...page(1, 2, 100), query: "kourouma" });
    vi.useFakeTimers();
    try {
      fireEvent.change(screen.getByRole("searchbox", { name: "Chercher dans la boutique" }), { target: { value: "  Kourouma " } });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(400);
      });
    } finally {
      vi.useRealTimers();
    }
    await waitFor(() => expect(grid().getAllByRole("link")).toHaveLength(2));
    expect(searches.at(-1)).toEqual({ q: "Kourouma", from: 1, store: "page-237" });

    // No match: said, with the way back to the whole shelf.
    searchAnswer = async () => ({ ...page(1, 0), query: "zzz" });
    fireEvent.change(screen.getByRole("searchbox", { name: "Chercher dans la boutique" }), { target: { value: "zzz" } });
    fireEvent.submit(screen.getByRole("searchbox", { name: "Chercher dans la boutique" }).closest("form")!);
    expect(await screen.findByText("Aucun livre de la boutique ne correspond à « zzz ».")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Effacer la recherche" }));
    await waitFor(() => expect(grid().getAllByRole("link")).toHaveLength(20));
  });

  it("« À propos » and « Horaires » once an approved change wrote them (story 03-07), as text", async () => {
    const about = "<b>Page 237</b> est une petite librairie de Bastos.\n\nOuverte en 2016.";
    answers["/v1/stores/{slug}"] = { status: 200, data: { ...STORE, about: asWritten(about), hours: "Lun – sam · 9 h – 19 h · dimanche fermé" } };
    renderWithIntl(await StorePage(params("page-237")));
    const aboutBlock = screen.getByRole("heading", { name: "À propos" }).parentElement!;
    expect(aboutBlock).toHaveTextContent("<b>Page 237</b> est une petite librairie de Bastos.");
    expect(aboutBlock).not.toHaveTextContent(STORE.tagline!.value);
    // Not translated: no label, no toggle (story 12-06).
    expect(within(aboutBlock).queryByText(/Traduit automatiquement/)).toBeNull();
    expect(aboutBlock.querySelector("b")).toBeNull();
    const pickup = screen.getByRole("heading", { name: "Retrait à la boutique" }).parentElement!;
    expect(pickup).toHaveTextContent(STORE.address!);
    expect(pickup).toHaveTextContent("HorairesLun – sam · 9 h – 19 h · dimanche fermé");
  });

  it("60 copies: 20 shown, then « Afficher 20 livres de plus » while 20 or more remain", async () => {
    answers["/v1/stores/{slug}"] = { status: 200, data: { ...STORE, inStock: 60 } };
    searchAnswer = async ({ from }) => (from === 1 ? page(1, 60) : from && typeof from === "object" && from.after === "after-1" ? page(2, 60) : page(3, 60));
    renderWithIntl(await StorePage(params("page-237")));
    fireEvent.click(screen.getByRole("button", { name: "Afficher 20 livres de plus" }));
    await waitFor(() => expect(within(screen.getByRole("list", { name: "Les livres de Page 237" })).getAllByRole("link")).toHaveLength(40));
    expect(screen.getByRole("button", { name: "Afficher 20 livres de plus" })).toBeInTheDocument();
  });

  it("an approved shop with no copies: the empty shelf, no search, a page all the same", async () => {
    answers["/v1/stores/{slug}"] = { status: 200, data: { ...STORE, tagline: null, address: null, activityType: null, inStock: 0, usedInStock: 0 } };
    renderWithIntl(await StorePage(params("page-237")));
    expect(screen.getByRole("heading", { name: "Pas encore de livres en rayon." })).toBeInTheDocument();
    expect(screen.getByText("Aucun livre")).toBeInTheDocument();
    expect(screen.getByText("Bastos, Yaoundé · sur Binah Shelf depuis novembre 2026")).toBeInTheDocument();
    expect(searches).toEqual([]);
    expect(screen.queryByRole("heading", { name: "À propos" })).toBeNull();
  });

  it("the search down: the shop shows, its shelf says so and retries", async () => {
    answers["/v1/stores/{slug}"] = { status: 200, data: STORE };
    searchAnswer = async () => {
      throw new Error("down");
    };
    renderWithIntl(await StorePage(params("page-237")));
    expect(screen.getByRole("heading", { level: 1, name: "Page 237" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Les livres n’ont pas pu être chargés.");
    searchAnswer = async () => page(1, 3);
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(within(screen.getByRole("list", { name: "Les livres de Page 237" })).getAllByRole("link")).toHaveLength(3));
  });

  it("its title and description; any other slug, pending included, is a real 404", async () => {
    answers["/v1/stores/{slug}"] = { status: 200, data: { ...STORE, tagline: null } };
    const description = "Page 237, Bastos, Yaoundé : ses livres en stock sur Binah Shelf.";
    // Story 14-06: its address in each language (hreflang) and its link preview.
    expect(await storeMetadata(params("page-237"))).toEqual({
      title: "Page 237",
      description,
      alternates: {
        canonical: "http://localhost:3000/fr/stores/page-237",
        languages: {
          fr: "http://localhost:3000/fr/stores/page-237",
          en: "http://localhost:3000/en/stores/page-237",
          "x-default": "http://localhost:3000/fr/stores/page-237",
        },
      },
      openGraph: { type: "website", title: "Page 237", description, url: "http://localhost:3000/fr/stores/page-237" },
    });
    expect((await storeMetadata({ params: Promise.resolve({ slug: "page-237", locale: "en" }) })).alternates?.canonical).toBe(
      "http://localhost:3000/en/stores/page-237",
    );
    answers["/v1/stores/{slug}"] = { status: 404 };
    expect(await storeMetadata(params("en-attente"))).toEqual({});
    await expect(StorePage(params("en-attente"))).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(notFound).toHaveBeenCalledOnce();
  });
});

describe("the shop page's client messages", () => {
  it("send what « Partager » and « Le rayon » read in the browser", async () => {
    const { CLIENT_NAMESPACES } = await import("@/lib/client-messages");
    expect(CLIENT_NAMESPACES.stores).toEqual(expect.arrayContaining(["stores", "book", "search"]));
  });
});

describe("a shop's words translated (story 12-06)", () => {
  const ABOUT = "Une petite librairie tenue en famille.";
  const translated = (text: string) => ({ value: `[en] ${text}`, original: text, sourceLang: "fr", lang: "en", status: "translated" as const });

  it("translated about toggles: the translation with its label and lang, one tap shows the original in French", async () => {
    answers["/v1/stores/{slug}"] = { status: 200, data: { ...STORE, about: translated(ABOUT) } };
    renderWithIntl(await StorePage(params("page-237")));
    const aboutBlock = screen.getByRole("heading", { name: "À propos" }).parentElement!;
    const text = within(aboutBlock).getByText(`[en] ${ABOUT}`);
    expect(text).toHaveAttribute("lang", "en");
    expect(aboutBlock).toHaveTextContent("Traduit automatiquement · Voir l’original");
    fireEvent.click(within(aboutBlock).getByRole("button", { name: "Voir l’original" }));
    expect(within(aboutBlock).getByText(ABOUT)).toHaveAttribute("lang", "fr");
    expect(within(aboutBlock).getByRole("button", { name: "Voir la traduction" })).toBeInTheDocument();
    // One label for the block.
    expect(aboutBlock.querySelectorAll('[data-slot="translation-label"]')).toHaveLength(1);
  });

  it("a shop with both texts: the tagline in the header and « À propos » below, each translated with its own label and toggle (review 1)", async () => {
    const tagline = "Livres d’occasion à Bastos";
    answers["/v1/stores/{slug}"] = { status: 200, data: { ...STORE, tagline: translated(tagline), about: translated(ABOUT) } };
    renderWithIntl(await StorePage(params("page-237")));
    const header = screen.getByRole("heading", { level: 1, name: "Page 237" }).closest("header")!;
    const headerText = within(header).getByText(`[en] ${tagline}`);
    expect(headerText).toHaveAttribute("lang", "en");
    expect(header.querySelectorAll('[data-slot="translation-label"]')).toHaveLength(1);
    const aboutBlock = screen.getByRole("heading", { name: "À propos" }).parentElement!;
    expect(within(aboutBlock).getByText(`[en] ${ABOUT}`)).toHaveAttribute("lang", "en");
    expect(within(aboutBlock).queryByText(`[en] ${tagline}`)).not.toBeInTheDocument();
    fireEvent.click(within(header).getByRole("button", { name: "Voir l’original" }));
    expect(within(header).getByText(tagline)).toHaveAttribute("lang", "fr");
    // The « À propos » block keeps its translation: each text toggles on its own.
    expect(within(aboutBlock).getByText(`[en] ${ABOUT}`)).toBeInTheDocument();
  });

  it("a shop with a tagline only: the sentence fills « À propos », never twice on the page", async () => {
    const tagline = "Livres d’occasion à Bastos";
    answers["/v1/stores/{slug}"] = { status: 200, data: { ...STORE, tagline: translated(tagline), about: null } };
    renderWithIntl(await StorePage(params("page-237")));
    expect(screen.getAllByText(`[en] ${tagline}`)).toHaveLength(1);
    const aboutBlock = screen.getByRole("heading", { name: "À propos" }).parentElement!;
    expect(within(aboutBlock).getByText(`[en] ${tagline}`)).toBeInTheDocument();
  });

  it("the page asks the API in its own language, and the metadata reads the translated tagline", async () => {
    const tagline = "Livres d’occasion à Bastos";
    const calls: unknown[] = [];
    const GET = client.GET;
    client.GET = async (path: string, init?: { params?: { query?: Record<string, unknown> } }) => {
      calls.push(init?.params);
      return GET(path, init);
    };
    try {
      answers["/v1/stores/{slug}"] = { status: 200, data: { ...STORE, tagline: translated(tagline) } };
      const metadata = await storeMetadata({ params: Promise.resolve({ slug: "page-237-en", locale: "en" }) });
      expect(metadata.description).toBe(`[en] ${tagline}`);
      expect(calls.at(-1)).toMatchObject({ header: { "accept-language": "en" } });
    } finally {
      client.GET = GET;
    }
  });

  it("a list row shows its tagline: as written without a label, translated with « Traduit automatiquement » and no toggle inside the link", async () => {
    const [first, second] = LIST.items;
    answers["/v1/stores"] = {
      status: 200,
      data: { ...LIST, items: [{ ...first!, tagline: { ...asWritten("Livres scolaires"), status: "original" } }, { ...second!, tagline: translated("Romans et polars") }] },
    };
    const calls: unknown[] = [];
    const GET = client.GET;
    client.GET = async (path: string, init?: { params?: { query?: Record<string, unknown> } }) => {
      calls.push(init?.params);
      return GET(path, init);
    };
    try {
      renderWithIntl(await StoresPage({ params: Promise.resolve({ locale: "en" }), ...search({}) }));
    } finally {
      client.GET = GET;
    }
    // The list asks the API in the page's language (review 2): `/en/stores` reads the English memory.
    expect(calls.at(-1)).toMatchObject({ header: { "accept-language": "en" } });
    const shops = within(screen.getByRole("region", { name: "Les boutiques" })).getAllByRole("link");
    expect(shops[0]).toHaveTextContent("Livres scolaires");
    expect(shops[0]).not.toHaveTextContent("Traduit automatiquement");
    expect(within(shops[1]!).getByText("[en] Romans et polars")).toHaveAttribute("lang", "en");
    expect(shops[1]).toHaveTextContent("Traduit automatiquement");
    expect(within(shops[1]!).queryByRole("button")).toBeNull();
  });
});
