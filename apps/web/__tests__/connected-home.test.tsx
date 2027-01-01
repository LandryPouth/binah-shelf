import type { BookCard, ConnectedHome as Home } from "@binah/openapi-client";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
import messages from "../messages/fr.json";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
const getSessionUser = vi.fn();
vi.mock("@/lib/session", () => ({ getSessionUser: () => getSessionUser() }));
vi.mock("@/lib/api", () => ({ api: {}, visitorApi: async () => ({ GET: apiGet }) }));
const apiGet = vi.fn();
vi.mock("@/components/home/public-home", () => ({ PublicHome: () => <p>la page publique</p> }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));

const { ConnectedHome } = await import("@/components/connected-home/connected-home");
const { BookViewed } = await import("@/components/connected-home/book-viewed");
const { saveTastes, recordBookView } = await import("@/lib/connected-home");
const { CLIENT_NAMESPACES, pickMessages } = await import("@/lib/client-messages");
const { default: HomePage } = await import("@/app/[locale]/(reader)/page");

const fetchMock = vi.fn<typeof fetch>();

const book = (n: number, over: Partial<BookCard> = {}): BookCard => ({
  slug: `livre-${n}`,
  title: `Livre ${n}`,
  author: "Mongo Beti",
  photoUrl: null,
  photoIsCover: false,
  minPriceXaf: 5000 + n * 100,
  shopsCount: 1,
  matchedAlias: null,
  languages: ["fr"],
  ...over,
} as BookCard);

/** Aïcha's home, as the API answers it for criterion 1. */
function aicha(over: Partial<Home> = {}): Home {
  return {
    greeting: { firstName: "Aïcha", today: "2026-11-27", place: { city: "YAOUNDE", district: "Bastos" } },
    shelfCount: 12,
    picks: [1, 2, 3, 4].map((n) => ({ ...book(n), matchPercent: 100 - n })),
    hasSignals: true,
    tiles: {
      onItsWay: {
        ref: "BNH-2611-0042",
        status: "ACCEPTED",
        title: "Ville cruelle",
        otherBooks: 0,
        storeName: "Page 237",
        mode: "SELLER_DELIVERY",
        delay: "NEXT_DAY",
        delayLabel: "Demain",
        pickupWindow: null,
        pickupSlot: null,
      },
      foundRequest: { title: "Le Monde s’effondre", shops: 2, priceXaf: 5500, bookSlug: null },
      shelf: { count: 12, drops: 1, dropTitle: "Americanah", dropLanguage: null, dropPriceXaf: 7500 },
      city: { city: "YAOUNDE", shops: 3, openShopName: "Page 237", openShopSlug: "page-237" },
    },
    similar: { because: { slug: "les-impatientes", title: "Les Impatientes" }, books: [5, 6, 7, 8, 9].map((n) => book(n)) },
    tastes: ["ROMANS", "USED"],
    shops: [{ slug: "page-237", name: "Page 237", arrivals: 14 }],
    ...over,
  } as Home;
}

const EMPTY_TILES: Home["tiles"] = { onItsWay: null, foundRequest: null, shelf: null, city: null };

function renderHome(home: Home, locale: "fr" | "en" = "fr") {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "fr" ? messages : english}>
      <ConnectedHome home={home} />
    </NextIntlClientProvider>,
  );
}

const tileLabels = () => Array.from(document.querySelectorAll('[data-slot="tile"] > span:first-child')).map((label) => label.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("the connected home (story 11-07)", () => {
  it("home of a reader with tastes, shelf and order (criterion 1)", () => {
    renderHome(aicha());
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Bonjour, Aïcha.");
    expect(screen.getByText("Vendredi 27 novembre · Bastos, Yaoundé")).toBeInTheDocument();
    expect(screen.getByText("Acquiers l’intelligence, un livre à la fois.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Mon étagère · 12" })).toHaveAttribute("href", "/shelf");
    expect(screen.getByRole("link", { name: "Chercher un livre" })).toHaveAttribute("href", "/search");

    // « Pour vous, cette semaine »: 4 books, each with « 99 % pour vous ».
    const picks = screen.getByRole("list", { name: "Livres choisis pour vous" });
    expect(within(picks).getAllByRole("listitem")).toHaveLength(4);
    expect(within(picks).getByText("99 %")).toBeInTheDocument();
    expect(within(picks).getAllByText("pour vous")).toHaveLength(4);
    expect(within(picks).getAllByRole("link")[0]).toHaveAttribute("href", "/books/livre-1");

    // The four tiles, in the board's order, each a link.
    expect(tileLabels()).toEqual(["En route", "Demande exaucée", "Mon étagère", "Dans votre ville"]);
    const onItsWay = screen.getByRole("link", { name: /En route/ });
    expect(onItsWay).toHaveAttribute("href", "/orders/BNH-2611-0042");
    expect(onItsWay).toHaveTextContent("Ville cruelle");
    expect(onItsWay).toHaveTextContent("Page 237 · Livraison");
    expect(onItsWay).toHaveTextContent("Livraison le lendemain");
    expect(screen.getByRole("link", { name: /Demande exaucée/ })).toHaveTextContent("2 boutiques ont Le Monde s’effondre");
    expect(screen.getByRole("link", { name: /Demande exaucée/ })).toHaveTextContent(/dès 5\s500\sF/);
    expect(screen.getByRole("link", { name: /Mon étagère.*Americanah/ })).toHaveTextContent(/Americanah baisse à 7\s500\sF/);
    expect(screen.getByRole("link", { name: /Mon étagère.*Americanah/ })).toHaveTextContent("12 envies · 1 baisse");
    expect(screen.getByRole("link", { name: /Dans votre ville/ })).toHaveTextContent("3 libraires à Yaoundé");
    expect(screen.getByRole("link", { name: /Dans votre ville/ })).toHaveTextContent("Page 237 est ouverte");

    // « Parce que vous avez aimé Les Impatientes », 5 books; « Ce qu'on retient »; « Vos libraires ».
    expect(screen.getByRole("heading", { name: "Parce que vous avez aimé Les Impatientes" })).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Livres proches de Les Impatientes" })).getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByText("Vous lisez surtout des romans, souvent d’occasion.")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Vos goûts" })).getAllByRole("listitem").map((chip) => chip.textContent)).toEqual(["Romans", "Livres d’occasion"]);
    expect(screen.getByText("14 arrivages cette semaine")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Vitrine de Page 237" })).toHaveAttribute("href", "/stores/page-237");
    // « Le fil » is Phase 2: not built.
    expect(screen.queryByText("Le fil")).not.toBeInTheDocument();
  });

  it("tiles without data are absent (criterion 3); an action fills each place, never an empty tile", () => {
    renderHome(aicha({ tiles: EMPTY_TILES, greeting: { firstName: "Aïcha", today: "2026-11-27", place: null } }));
    expect(tileLabels()).toEqual(["On cherche pour vous", "Catalogue", "Librairies", "Vos envies"]);
    for (const absent of ["En route", "Demande exaucée", "Mon étagère", "Dans votre ville"]) expect(screen.queryByText(absent)).not.toBeInTheDocument();
    expect(screen.getByText("Vendredi 27 novembre")).toBeInTheDocument();
    for (const tile of document.querySelectorAll('[data-slot="tile"]')) expect(tile.textContent?.trim()).not.toBe("");
  });

  it("two tiles present: two actions complete the four places", () => {
    renderHome(aicha({ tiles: { ...EMPTY_TILES, shelf: { count: 3, drops: 0, dropTitle: null, dropLanguage: null, dropPriceXaf: null }, city: aicha().tiles.city } }));
    expect(tileLabels()).toEqual(["Mon étagère", "Dans votre ville", "On cherche pour vous", "Catalogue"]);
    expect(screen.getByText("3 livres vous attendent")).toBeInTheDocument();
    expect(screen.getByText("3 envies")).toBeInTheDocument();
  });

  it("a new reader with no signal is asked what they like, which opens « Vos goûts »", async () => {
    renderHome(aicha({ picks: [], hasSignals: false, tastes: [], similar: null, shops: [], shelfCount: 0, tiles: EMPTY_TILES }));
    expect(screen.queryByRole("list", { name: "Livres choisis pour vous" })).not.toBeInTheDocument();
    expect(screen.getByText("Dites-nous ce que vous aimez")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Parce que vous avez aimé/ })).not.toBeInTheDocument();
    expect(screen.getByText("Les boutiques de vos commandes et de votre étagère apparaîtront ici.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Choisir mes goûts" }));
    expect(await screen.findByRole("dialog", { name: "Vos goûts" })).toBeInTheDocument();
  });

  it("signals but nothing in stock for them: an honest line and « Affiner mes goûts », no number made up", () => {
    renderHome(aicha({ picks: [] }));
    expect(screen.getByText("Rien en stock pour vos goûts cette semaine")).toBeInTheDocument();
    expect(screen.queryByText(/pour vous$/)).not.toBeInTheDocument();
  });

  it("tastes change picks at once (criterion 2): « Mettre à jour » saves the tastes and reads the page again", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ tastes: ["ROMANS", "BD_MANGAS"] }), { status: 200 }));
    renderHome(aicha());
    await userEvent.click(screen.getByRole("button", { name: "Pourquoi\u00a0?" }));
    const dialog = await screen.findByRole("dialog", { name: "Vos goûts" });
    expect(within(dialog).getByText("Touchez pour ajouter ou retirer. Les suggestions changent tout de suite.")).toBeInTheDocument();
    expect(
      within(dialog).getByText("Calculé à partir de vos goûts, de votre étagère, de vos commandes et des livres que vous avez ouverts. Rien n’est partagé avec les boutiques."),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Romans" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(within(dialog).getByRole("button", { name: "Livres d’occasion" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "BD & mangas" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Mettre à jour" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/me/tastes");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toEqual({ tastes: ["ROMANS", "BD_MANGAS"] });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("« Plus tard » closes without saving; a refused save says so and keeps the dialog", async () => {
    renderHome(aicha());
    await userEvent.click(screen.getByRole("button", { name: "Affiner mes goûts" }));
    await userEvent.click(await screen.findByRole("button", { name: "Plus tard" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValue(new Response("{}", { status: 500 }));
    await userEvent.click(screen.getByRole("button", { name: "Affiner mes goûts" }));
    await userEvent.click(await screen.findByRole("button", { name: "Mettre à jour" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Vos goûts n’ont pas pu être enregistrés. Réessayez.");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("delivery in English, no carrier (criterion 8)", () => {
    const { container } = renderHome(aicha(), "en");
    const onItsWay = screen.getByRole("link", { name: /On its way/ });
    expect(onItsWay).toHaveTextContent("Page 237 · Delivery");
    expect(onItsWay).toHaveTextContent("Next-day delivery");
    expect(container.textContent).not.toMatch(/SELLER_PARTNER|carrier|transporteur/i);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Hello, Aïcha.");
    expect(screen.getByText("Friday 27 November · Bastos, Yaoundé")).toBeInTheDocument();
    expect(screen.getByText("You mostly read novels, often second-hand.")).toBeInTheDocument();
    // The fixtures' words aside (titles, shops, places), no French is left on the /en page.
    const words = (container.textContent ?? "")
      .replace(/Aïcha|Yaoundé|Le Monde s’effondre|Les Impatientes|Ville cruelle|Americanah|Page 237|Bastos|Livre \d|Mongo Beti/g, "");
    expect(words).not.toMatch(/[éèàùç«»]|\b(pour vous|boutique|livres?|dès|Vitrine)\b/i);
  });

  it("a pickup order reads « Retrait à la boutique » and its half-day", () => {
    renderHome(
      aicha({
        tiles: {
          ...EMPTY_TILES,
          onItsWay: { ...aicha().tiles.onItsWay!, mode: "CUSTOMER_PICKUP", delay: null, delayLabel: null, pickupWindow: { day: "2026-11-28", weekday: 6, from: 540, to: 720 }, pickupSlot: null },
        },
      }),
    );
    const onItsWay = screen.getByRole("link", { name: /En route/ });
    expect(onItsWay).toHaveTextContent("Page 237 · Retrait à la boutique");
    expect(onItsWay).toHaveTextContent(/samedi/i);
  });

  it("the sentence of « Ce qu'on retient », in both languages", () => {
    const cases: [Home["tastes"], string, string][] = [
      [["ROMANS", "ESSAIS", "BD_MANGAS"], "Vous lisez surtout des romans, des BD et des mangas, ainsi que des essais et documents.", "You mostly read novels, comics and manga, as well as essays and non-fiction."],
      [["ROMANS", "JEUNESSE", "RELIGION"], "Vous lisez surtout des romans, des livres jeunesse et des livres de religion.", "You mostly read novels, children’s books and religious books."],
      [["ENGLISH", "USED"], "Vous lisez surtout en anglais, souvent d’occasion.", "You mostly read in English, often second-hand."],
      [["USED"], "Vous aimez les livres d’occasion.", "You like second-hand books."],
      [["JEUNESSE", "ENGLISH"], "Vous lisez surtout des livres jeunesse, en anglais.", "You mostly read children’s books, in English."],
    ];
    for (const [tastes, fr, en] of cases) {
      const ordered = (["ROMANS", "SCOLAIRE", "JEUNESSE", "BUSINESS", "BD_MANGAS", "RELIGION", "ESSAIS", "ENGLISH", "USED"] as const).filter((taste) => tastes.includes(taste));
      const french = renderHome(aicha({ tastes: ordered }));
      expect(screen.getByText(fr)).toBeInTheDocument();
      french.unmount();
      const englishView = renderHome(aicha({ tastes: ordered }), "en");
      expect(screen.getByText(en)).toBeInTheDocument();
      englishView.unmount();
    }
  });

  it("the dialog's words reach the browser: the segment carries « Vos goûts »", () => {
    expect(pickMessages(messages, CLIENT_NAMESPACES.connectedHome)).toEqual({ connectedHome: { tastes: messages.connectedHome.tastes } });
  });
});

describe("one book once: the languages a card says (story 15-14, criteria 1 and 8)", () => {
  const both = book(1, { languages: ["fr", "en"], titleLanguage: "fr" });
  const english = book(5, { languages: ["en"], titleLanguage: "fr" });
  const pair = (over: Partial<Home> = {}) => aicha({ picks: [{ ...both, matchPercent: 90 }], similar: { because: { slug: "x", title: "X" }, books: [english] }, ...over });
  const lines = () => [...document.querySelectorAll("[data-slot=book-languages]")].map((line) => line.textContent!.replace(/\s+/g, " "));

  it("in French, on a pick and on « Parce que vous avez aimé »", () => {
    renderHome(pair());
    expect(lines()).toEqual(["Langues : Français, anglais", "Langues : Anglais"]);
  });

  it("in English", () => {
    renderHome(pair({ picks: [{ ...book(1, { languages: ["en", "fr"], titleLanguage: "en" }), matchPercent: 90 }], similar: { because: { slug: "x", title: "X" }, books: [book(5, { languages: ["fr"], titleLanguage: "en" })] } }), "en");
    expect(lines()).toEqual(["Languages: English, French", "Languages: French"]);
  });

  it("an answer cached before, without languages: no line", () => {
    renderHome(pair({ picks: [{ ...book(1, { languages: undefined }), matchPercent: 90 }], similar: null }));
    expect(lines()).toEqual([]);
  });
});

describe("/ branches on the session (criterion 1)", () => {
  it("a signed-out visitor gets the public home; the connected home is never asked for", async () => {
    getSessionUser.mockResolvedValue(null);
    render(await HomePage({}));
    expect(screen.getByText("la page publique")).toBeInTheDocument();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it("a signed-in reader gets their home from /v1/me/home, never cached", async () => {
    getSessionUser.mockResolvedValue({ id: "aicha", name: "Aïcha Mbarga" });
    apiGet.mockResolvedValue({ data: aicha(), response: new Response(null, { status: 200 }) });
    render(<NextIntlClientProvider locale="fr" messages={messages}>{await HomePage({})}</NextIntlClientProvider>);
    expect(apiGet).toHaveBeenCalledWith("/v1/me/home", { params: { query: { lang: "fr" } }, cache: "no-store" });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Bonjour, Aïcha.");
  });

  it("story 15-14, criterion 11: /en asks the home in English", async () => {
    getSessionUser.mockResolvedValue({ id: "aicha", name: "Aïcha Mbarga" });
    apiGet.mockResolvedValue({ data: aicha(), response: new Response(null, { status: 200 }) });
    render(<NextIntlClientProvider locale="en" messages={english}>{await HomePage({ params: Promise.resolve({ locale: "en" }) })}</NextIntlClientProvider>);
    expect(apiGet).toHaveBeenCalledWith("/v1/me/home", { params: { query: { lang: "en" } }, cache: "no-store" });
  });

  it("a reader who has not accepted the terms gets the public home; /v1/me/home is not asked (story 13-03)", async () => {
    getSessionUser.mockResolvedValue({ id: "aicha", name: "Aïcha Mbarga", termsAccepted: false });
    render(await HomePage({}));
    expect(screen.getByText("la page publique")).toBeInTheDocument();
    expect(apiGet).not.toHaveBeenCalled();
  });

  it("the API down or the session gone: the public home stands in", async () => {
    getSessionUser.mockResolvedValue({ id: "aicha", name: "Aïcha Mbarga" });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    apiGet.mockResolvedValue({ data: undefined, response: new Response(null, { status: 503 }) });
    render(await HomePage({}));
    expect(screen.getByText("la page publique")).toBeInTheDocument();
    expect(error).toHaveBeenCalled();
    apiGet.mockResolvedValue({ data: undefined, response: new Response(null, { status: 401 }) });
    const again = render(await HomePage({}));
    expect(within(again.container).getByText("la page publique")).toBeInTheDocument();
    error.mockRestore();
  });
});

describe("book views (criterion 5)", () => {
  it("a signed-in reader's book page sends its slug once, as a beacon; nothing is drawn", async () => {
    const sendBeacon = vi.fn(() => true);
    vi.stubGlobal("navigator", { ...navigator, sendBeacon });
    const { container } = await act(async () => render(<BookViewed slug="americanah" />));
    expect(container).toBeEmptyDOMElement();
    expect(sendBeacon).toHaveBeenCalledTimes(1);
    const [url, body] = sendBeacon.mock.calls[0]! as unknown as [string, Blob];
    expect(url).toBe("/api/v1/me/views");
    expect(body.type).toBe("application/json");
    expect(JSON.parse(await body.text())).toEqual({ bookSlug: "americanah" });
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("no beacon, or one that throws: the view is dropped silently", () => {
    expect(recordBookView("americanah", undefined)).toBe(false);
    expect(recordBookView("americanah", { sendBeacon: undefined as never })).toBe(false);
    expect(
      recordBookView("americanah", {
        sendBeacon: () => {
          throw new TypeError("refused");
        },
      }),
    ).toBe(false);
  });

  it("saveTastes reads a 401 as signed out", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }));
    expect(await saveTastes(["ROMANS"])).toEqual({ ok: false, error: "signedOut" });
  });
});

describe("the connected home: the copy's language (story 15-15)", () => {
  const home = (language: string | null) => {
    const tiles = aicha().tiles;
    return aicha({ tiles: { ...tiles, onItsWay: { ...tiles.onItsWay!, title: "Deep Work", language }, shelf: { ...tiles.shelf!, dropTitle: "Americanah", dropLanguage: language } } });
  };

  it("« En route » and « baisse à » name a language that is not the page's (criteria 8, 9)", () => {
    renderHome(home("en"));
    expect(document.body.textContent).toContain("Deep Work (anglais)");
    expect(document.body.textContent).toContain("Americanah (anglais) baisse à");
  });

  it("the page's own language, or none, says nothing (criteria 6, 8)", () => {
    renderHome(home("fr"));
    expect(document.body.textContent).toContain("Deep Work");
    expect(document.body.textContent).not.toContain("(français)");
    expect(document.body.textContent).toContain("Americanah baisse à");
  });
});
