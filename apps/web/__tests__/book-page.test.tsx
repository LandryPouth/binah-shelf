import type { BookPage as BookPageData } from "@binah/openapi-client";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";

const getBookPage = vi.fn();
vi.mock("@/lib/books", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/books")>()),
  getBookPage: (slug: string, listing: string | undefined) => getBookPage(slug, listing),
}));

const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
const redirect = vi.fn((to: string) => {
  throw new Error(`NEXT_REDIRECT ${to}`);
});
const push = vi.fn();
vi.mock("next/navigation", () => ({
  notFound: () => notFound(),
  redirect: (to: string) => redirect(to),
  usePathname: () => "/books/les-impatientes",
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(`listing=${ID}`),
}));

/** The heart (story 06-06): the session and the kept state the server reads for its first paint. */
const getSessionUser = vi.fn();
vi.mock("@/lib/session", () => ({ getSessionUser: () => getSessionUser() }));
vi.mock("@/lib/api", () => ({ visitorApi: () => Promise.resolve({}) }));
const readKept = vi.fn();
vi.mock("@/lib/shelf", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/shelf")>()),
  readKept: (_client: unknown, listingId: string) => readKept(listingId),
}));
/** A server component in the app; here its children render inside the test's own provider. */
vi.mock("@/components/shell/client-messages", () => ({
  ClientMessages: ({ children }: { children: React.ReactNode }) => children,
}));
const toast = { error: vi.fn(), info: vi.fn(), success: vi.fn() };
vi.mock("sonner", () => ({ toast }));
const fetchMock = vi.fn<typeof fetch>();

const { default: BookPage } = await import("@/app/(reader)/books/[slug]/page");
const { resetShelfSync } = await import("@/lib/shelf-sync");

const ID = "8b0c7d7e-1c1f-4f63-9a43-1f0f3a4b5c6d";
const NBSP = " ";

const seeded: BookPageData = {
  slug: "les-impatientes",
  title: "Les Impatientes",
  author: "Djaïli Amadou Amal",
  isbn: "978-2-490155-11-1",
  rayon: "ROMANS",
  language: "fr",
  publisher: "Emmanuelle Collas",
  publishedYear: 2020,
  format: "BROCHE",
  pages: 240,
  summary: "Trois femmes du Sahel, trois destins liés par le mariage forcé et la polygamie.",
  listing: {
    id: ID,
    store: { slug: "page-237", name: "Page 237", district: "Bastos", city: "YAOUNDE" },
    priceXaf: 7500,
    condition: "NEW",
    quantity: 3,
    photoUrl: null, photos: [],
  },
  lastCopy: false,
  sameRayon: [],
};

const other = (listingId: string, name: string, priceXaf: number) => ({
  listingId,
  store: { slug: name.toLowerCase().replace(/\W+/g, "-"), name, district: "Akwa", city: "DOUALA" as const },
  condition: "GOOD" as const,
  priceXaf,
});

const withListing = (over: Partial<NonNullable<BookPageData["listing"]>>, page: Partial<BookPageData> = {}): BookPageData => ({
  ...seeded,
  ...page,
  listing: { ...seeded.listing!, ...over },
});

/** `listing`: the address's `?listing=` (null: none). */
async function renderPage(book: BookPageData | null, listing: string | string[] | null = ID, extra: Record<string, string> = {}) {
  getBookPage.mockResolvedValue(book);
  const element = await BookPage({
    params: Promise.resolve({ slug: "les-impatientes" }),
    searchParams: Promise.resolve(listing === null ? { ...extra } : { listing, ...extra }),
  });
  return render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      {element}
    </NextIntlClientProvider>,
  );
}

const price = (text: string) => screen.getAllByText(text, { normalizer: (t) => t })[0]!;

describe("/books/[slug]", () => {
  beforeEach(() => {
    getSessionUser.mockReset().mockResolvedValue(null);
    readKept.mockReset().mockResolvedValue(false);
    push.mockReset();
    toast.error.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    getBookPage.mockReset();
    notFound.mockClear();
    redirect.mockClear();
    // Each test is a new tab: no copy turned yet.
    resetShelfSync();
  });

  it("shows title, author, shop, price, condition and stock", async () => {
    await renderPage(seeded);
    expect(getBookPage).toHaveBeenCalledWith("les-impatientes", ID);
    expect(screen.getByRole("heading", { level: 1, name: "Les Impatientes" })).toHaveClass("font-serif", "text-ink");
    expect(screen.getAllByText("Djaïli Amadou Amal").length).toBeGreaterThan(0);
    expect(screen.getByText("Vendu par")).toBeInTheDocument();
    expect(screen.getAllByText("Page 237").length).toBeGreaterThan(0);
    expect(screen.getByText("· Bastos, Yaoundé", { exact: false })).toBeInTheDocument();
    expect(price(`7${NBSP}500${NBSP}F`)).toHaveClass("font-serif");
    expect(screen.getByText("3 en stock")).toBeInTheDocument();
    expect(screen.getAllByText("Romans").length).toBeGreaterThan(0);
    expect(screen.getByText(messages.book.paidOnBinah)).toBeInTheDocument();
  });

  it("keeps the positive ok badge for a new book only", async () => {
    const { unmount } = await renderPage(seeded);
    expect(within(document.querySelector("[data-slot=price-row]")!).getByText("Neuf")).toHaveClass("bg-ok-soft", "text-ok");
    unmount();
    await renderPage(withListing({ condition: "GOOD" }));
    const badge = within(document.querySelector("[data-slot=price-row]")!).getByText("Bon état");
    expect(badge).toHaveClass("bg-mist", "text-ink-2");
    expect(badge).not.toHaveClass("text-ok");
  });

  it("explains the condition", async () => {
    await renderPage(withListing({ condition: "VERY_GOOD" }));
    expect(screen.getByRole("heading", { name: "Ce que veut dire « Très bon état »" })).toBeInTheDocument();
    expect(screen.getByText(messages.book.conditionText.VERY_GOOD)).toBeInTheDocument();
  });

  it("no purchase button before the cart exists (epic 07)", async () => {
    await renderPage(seeded);
    expect(screen.queryByRole("button", { name: /panier/i })).toBeNull();
    const bar = document.querySelector("[data-slot=glass-bar]")!;
    expect(bar).toHaveAttribute("data-purchase", "open");
    expect(within(bar as HTMLElement).getByText("Chez Page 237 · Neuf")).toBeInTheDocument();
  });

  describe("address names the copy shown", () => {
    it("without a listing, it moves to the copy the API chose", async () => {
      await expect(renderPage(seeded, null)).rejects.toThrow(`NEXT_REDIRECT /books/les-impatientes?listing=${ID}`);
      expect(getBookPage).toHaveBeenCalledWith("les-impatientes", undefined);
    });

    it("with a listing the API did not choose (stale, foreign, malformed), it moves too", async () => {
      await expect(renderPage(seeded, "not-a-uuid")).rejects.toThrow(`NEXT_REDIRECT /books/les-impatientes?listing=${ID}`);
      await expect(renderPage(seeded, [ID, ID])).rejects.toThrow(`NEXT_REDIRECT /books/les-impatientes?listing=${ID}`);
    });

    it("keeps the address's other parameters", async () => {
      await expect(renderPage(seeded, null, { utm_source: "whatsapp" })).rejects.toThrow(
        `NEXT_REDIRECT /books/les-impatientes?listing=${ID}&utm_source=whatsapp`,
      );
    });

    it("with the listing shown, it stays", async () => {
      await renderPage(seeded, ID);
      expect(redirect).not.toHaveBeenCalled();
    });
  });

  describe("rule P5", () => {
    it("last copy line only for quantity 1", async () => {
      const { unmount } = await renderPage(withListing({ quantity: 1 }, { lastCopy: true, otherShopsCount: 2 }));
      expect(screen.getByText("Si celui-ci part, 2 autres boutiques l'ont")).toBeInTheDocument();
      expect(screen.getAllByText("Dernier exemplaire").length).toBeGreaterThan(0);
      unmount();

      await renderPage(withListing({ quantity: 1 }, { lastCopy: true, otherShopsCount: 1 }));
      expect(screen.getByText("Si celui-ci part, 1 autre boutique l'a")).toBeInTheDocument();
    });

    it("a copy at 1 beside the shop's other copies is not « Dernier exemplaire » (P5 per shop)", async () => {
      await renderPage(withListing({ quantity: 1 }, { lastCopy: false }));
      const row = document.querySelector("[data-slot=price-row]") as HTMLElement;
      expect(within(row).getByText("1 en stock")).toBeInTheDocument();
      expect(screen.queryByText("Dernier exemplaire")).toBeNull();
    });

    it("no last-copy line when no other shop has it, nor with stock 3", async () => {
      const { unmount } = await renderPage(withListing({ quantity: 1 }, { lastCopy: true, otherShopsCount: 0 }));
      expect(screen.queryByText(/Si celui-ci part/)).toBeNull();
      unmount();
      await renderPage(seeded);
      expect(screen.queryByText(/Si celui-ci part/)).toBeNull();
      expect(screen.queryByText("D'autres boutiques l'ont")).toBeNull();
    });

    it("sold out disables and lists other copies", async () => {
      const copies = [other("11111111-1111-4111-8111-111111111111", "Le Comptoir", 3800), other("22222222-2222-4222-8222-222222222222", "Feuillets", 4500)];
      await renderPage(withListing({ quantity: 0 }, { otherCopies: copies }));
      expect(screen.getByText("Page 237 n'en a plus.")).toBeInTheDocument();
      const bar = document.querySelector("[data-slot=glass-bar]")!;
      expect(bar).toHaveAttribute("data-purchase", "disabled");
      expect(within(bar as HTMLElement).getByText("Épuisé")).toBeInTheDocument();
      expect(screen.queryByText(/Me prévenir/)).toBeNull();
      expect(screen.queryByText(/Demander ce livre/)).toBeNull();

      const section = screen.getByRole("region", { name: "D'autres boutiques l'ont" });
      const links = within(section).getAllByRole("link");
      expect(links.map((a) => a.getAttribute("href"))).toEqual([
        "/books/les-impatientes?listing=11111111-1111-4111-8111-111111111111",
        "/books/les-impatientes?listing=22222222-2222-4222-8222-222222222222",
      ]);
      expect(within(links[0]!).getByText("Le Comptoir")).toBeInTheDocument();
      expect(within(links[0]!).getByText("Akwa, Douala")).toBeInTheDocument();
    });

    it("sold out here but the shop has another copy: that copy, and no other shop", async () => {
      const otherId = "44444444-4444-4444-8444-444444444444";
      await renderPage(withListing({ quantity: 0, condition: "VERY_GOOD" }, { sameShopCopy: { listingId: otherId, condition: "NEW", priceXaf: 9000 } }));
      expect(screen.getByText("Cet exemplaire est épuisé.")).toBeInTheDocument();
      expect(screen.queryByText("Page 237 n'en a plus.")).toBeNull();
      const link = document.querySelector("[data-slot=same-shop-copy]") as HTMLAnchorElement;
      expect(link).toHaveAttribute("href", `/books/les-impatientes?listing=${otherId}`);
      expect(within(link).getByText("Page 237 en a un autre :")).toBeInTheDocument();
      expect(within(link).getByText("Neuf")).toBeInTheDocument();
      expect(within(link).getByText(`9${NBSP}000${NBSP}F →`, { normalizer: (t) => t })).toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "D'autres boutiques l'ont" })).toBeNull();
      expect(screen.queryByText(/Plus aucune boutique/)).toBeNull();
      expect(document.querySelector("[data-slot=glass-bar]")).toHaveAttribute("data-purchase", "disabled");
    });

    it("sold out with none left anywhere shows the empty state", async () => {
      await renderPage(withListing({ quantity: 0 }, { otherCopies: [] }));
      expect(screen.getByRole("heading", { name: "Plus aucune boutique ne l'a pour l'instant." })).toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "D'autres boutiques l'ont" })).toBeNull();
    });
  });

  describe("editions (story 04-01)", () => {
    const presence = { publisher: "Présence Africaine", format: "POCHE" as const, publishedYear: 1971 };
    const africaines = { publisher: "Éditions Africaines", format: "BROCHE" as const, publishedYear: 1954 };

    it("edition label only with several editions", async () => {
      // The API sends `edition` only when the work has more than one: the copy's line names it.
      const { unmount } = await renderPage(withListing({ edition: presence }));
      const row = document.querySelector("[data-slot=price-row]") as HTMLElement;
      expect(within(row).getByText("Présence Africaine · poche · 1971")).toBeInTheDocument();
      expect(within(row).getByText("Édition")).toHaveClass("sr-only");
      unmount();

      // One edition: no label anywhere.
      await renderPage(seeded);
      expect(document.querySelector("[data-slot=edition-label]")).toBeNull();
    });

    it("each other shop's copy, and the same shop's copy, name their edition", async () => {
      const copies = [{ ...other("11111111-1111-4111-8111-111111111111", "Le Comptoir", 3800), edition: africaines }];
      const { unmount } = await renderPage(withListing({ quantity: 0, edition: presence }, { otherCopies: copies }));
      const section = screen.getByRole("region", { name: "D'autres boutiques l'ont" });
      expect(within(section).getByText("Éditions Africaines · broché · 1954")).toBeInTheDocument();
      unmount();

      const otherId = "44444444-4444-4444-8444-444444444444";
      await renderPage(
        withListing({ quantity: 0, edition: presence }, { sameShopCopy: { listingId: otherId, condition: "NEW", priceXaf: 9000, edition: africaines } }),
      );
      const link = document.querySelector("[data-slot=same-shop-copy]") as HTMLAnchorElement;
      expect(within(link).getByText("Éditions Africaines · broché · 1954")).toBeInTheDocument();
    });

    it("two editions that would read alike: each label adds its ISBN", async () => {
      await renderPage(withListing({ edition: { ...presence, isbn: "9782708705550" } }));
      const row = document.querySelector("[data-slot=price-row]") as HTMLElement;
      expect(within(row).getByText("Présence Africaine · poche · 1971 · ISBN 9782708705550")).toBeInTheDocument();
    });

    it("an edition with only some values says only those", async () => {
      await renderPage(withListing({ edition: { publisher: null, format: "RELIE", publishedYear: null } }));
      expect(within(document.querySelector("[data-slot=price-row]") as HTMLElement).getByText("relié")).toBeInTheDocument();
    });
  });

  it("rows open drawers on mobile", async () => {
    // One render per row: jsdom never ends the drawer's closing animation, which keeps the page inert.
    const open = async (row: RegExp, name: string) => {
      const view = await renderPage(seeded);
      const rows = document.querySelector("[data-slot=book-rows]")! as HTMLElement;
      await userEvent.click(within(rows).getByRole("button", { name: row }));
      const drawer = await screen.findByRole("dialog", { name });
      expect(drawer).toHaveAttribute("data-overlay-mode", "drawer");
      return { drawer, view };
    };

    let { drawer, view } = await open(/L’exemplaire/, "L’exemplaire");
    expect(within(drawer).getByText(messages.book.conditionText.NEW)).toBeInTheDocument();
    expect(within(drawer).getByText("Emmanuelle Collas")).toBeInTheDocument();
    expect(within(drawer).getByRole("button", { name: "Compris" })).toBeInTheDocument();
    view.unmount();

    ({ drawer, view } = await open(/La boutique/, "Page 237"));
    expect(within(drawer).getByText("Bastos, Yaoundé")).toBeInTheDocument();
    // No shop type before shops have one (epic 03): never « Librairie » for every shop.
    expect(within(drawer).queryByText(/Librairie/)).toBeNull();
    // « Voir la vitrine » opens the shop's page (story 03-05; hidden by 06-03 until it existed).
    expect(within(drawer).getByRole("link", { name: "Voir la vitrine" })).toHaveAttribute("href", "/stores/page-237");
    view.unmount();

    // The row is a button: its name is a short teaser, never the whole summary.
    const view3 = await renderPage(seeded);
    const row = within(view3.container.querySelector("[data-slot=book-rows]") as HTMLElement).getByRole("button", { name: /Résumé/ });
    expect(row).toHaveAccessibleName(/^Résumé\s?Trois femmes du Sahel, trois destins liés par le mariage…$/);
    view3.unmount();

    ({ drawer } = await open(/Résumé/, "Résumé"));
    expect(within(drawer).getByText(seeded.summary!)).toBeInTheDocument();
  });

  it("the copy's photos in order: the cover as main image, « L’exemplaire » shows them all (story 04-03)", async () => {
    const photo = (name: string) => `https://res.cloudinary.com/binah/image/upload/c_limit,h_1600,w_1600/e_improve/f_auto,q_auto/v1/binah-shelf/listings/${name}`;
    const photos = [photo("couverture"), photo("dos"), photo("defaut")];
    const used: BookPageData = { ...seeded, listing: { ...seeded.listing!, condition: "GOOD", photoUrl: photos[0]!, photos } };
    const view = await renderPage(used);
    const stand = document.querySelector("[data-slot=book-stand]")! as HTMLElement;
    expect(within(stand).getByRole("img", { name: "Photo de l'exemplaire, publiée par Page 237" })).toHaveAttribute("src", photos[0]);
    expect(within(stand).getByText("1/3")).toBeInTheDocument();
    // The computer: the row of photos, in order; one shown large on a tap.
    // Plain buttons, the shown one pressed (no tablist: no arrow keys nor tab panel promised).
    expect(screen.queryAllByRole("tab")).toEqual([]);
    const thumbs = within(screen.getByRole("group", { name: "Photos de l'exemplaire" })).getAllByRole("button");
    expect(thumbs.map((thumb) => thumb.querySelector("img")!.getAttribute("src"))).toEqual(photos);
    expect(thumbs.map((thumb) => thumb.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
    await userEvent.click(screen.getByRole("button", { name: "Voir la photo 3 sur 3" }));
    expect(screen.getByRole("button", { name: "Voir la photo 3 sur 3" })).toHaveAttribute("aria-pressed", "true");
    expect(within(stand).getByRole("img", { name: /Photo de l'exemplaire/ })).toHaveAttribute("src", photos[2]);
    expect(within(stand).getByText("3/3")).toBeInTheDocument();
    view.unmount();
    // The phone: « L’exemplaire » lists them in order.
    await renderPage(used);
    const rows = document.querySelector("[data-slot=book-rows]")! as HTMLElement;
    await userEvent.click(within(rows).getByRole("button", { name: /L’exemplaire/ }));
    const drawer = await screen.findByRole("dialog", { name: "L’exemplaire" });
    const list = within(drawer).getByRole("list", { name: "Photos de l'exemplaire" });
    expect(within(list).getAllByRole("img").map((img) => img.getAttribute("src"))).toEqual(photos);
  });

  it("a copy without photo: its generated cover, no row of photos", async () => {
    await renderPage(seeded);
    expect(document.querySelector("[data-slot=book-stand] [data-cover=generated]")).not.toBeNull();
    expect(screen.queryByRole("group", { name: "Photos de l'exemplaire" })).toBeNull();
    expect(document.querySelector("[data-slot=photo-count]")).toBeNull();
  });

  it("the desktop shows the same content on the page", async () => {
    await renderPage(seeded);
    // « Vendu par » names the shop and opens its page (story 03-05, board Livre).
    const seller = document.querySelector("[data-slot=seller]")! as HTMLElement;
    expect(within(seller).getByRole("link", { name: "Page 237" })).toHaveAttribute("href", "/stores/page-237");
    const details = document.querySelector("[data-slot=book-details]")! as HTMLElement;
    expect(within(details).getByText("Éditeur")).toBeInTheDocument();
    expect(within(details).getByText("240")).toBeInTheDocument();
    expect(within(details).getByText("Broché")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Ce que veut dire « Neuf »" })).toBeInTheDocument();
    expect(screen.getAllByText(seeded.summary!).length).toBeGreaterThan(0);
  });

  it("missing details are left out", async () => {
    await renderPage({ ...seeded, publisher: null, pages: null, publishedYear: null, format: null, isbn: null, summary: null });
    const details = document.querySelector("[data-slot=book-details]")! as HTMLElement;
    expect(within(details).queryByText("Éditeur")).toBeNull();
    expect(within(details).queryByText("Pages")).toBeNull();
    expect(within(details).queryByText("ISBN")).toBeNull();
    expect(within(details).getByText("Langue")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\[nombre\]|\[ISBN|null|undefined/);
    expect(screen.queryByRole("button", { name: /Résumé/ })).toBeNull();
  });

  it("a book with no genre or language (story 04-07): no tag, no detail row, no rayon in the trail", async () => {
    await renderPage({ ...seeded, rayon: null, language: null, publisher: null, pages: null, publishedYear: null, format: null, isbn: null, summary: null });
    expect(screen.getByRole("heading", { level: 1, name: "Les Impatientes" })).toBeInTheDocument();
    expect(screen.queryByText("Romans")).toBeNull();
    expect(screen.queryByText("Français")).toBeNull();
    const details = document.querySelector("[data-slot=book-details]") as HTMLElement | null;
    if (details) expect(within(details).queryByText("Langue")).toBeNull();
    expect(screen.queryByText("Langue")).toBeNull();
    expect(document.body.textContent).not.toMatch(/rayonNames|null|undefined/);
  });

  it("the same-rayon rail names each copy's shop, hidden when empty", async () => {
    const { unmount } = await renderPage(seeded);
    expect(screen.queryByRole("heading", { name: "Du même rayon" })).toBeNull();
    unmount();
    await renderPage({
      ...seeded,
      sameRayon: [
        {
          listingId: "33333333-3333-4333-8333-333333333333",
          book: { slug: "munyal", title: "Munyal", author: "Djaïli Amadou Amal" },
          store: { slug: "page-237", name: "Page 237", district: "Bastos" },
          condition: "NEW",
          photoUrl: null,
          priceXaf: 6000,
        },
      ],
    });
    const rail = screen.getByRole("list", { name: "Livres du même rayon" });
    expect(within(rail).getByRole("link")).toHaveAttribute("href", "/books/munyal?listing=33333333-3333-4333-8333-333333333333");
    // Each copy names its own shop and where it is (rule P5; « shop · district » since 06-02).
    expect(rail.querySelector("[data-slot=listing-place]")?.textContent).toBe("Page 237 · Bastos");
    expect(rail.textContent).not.toMatch(/dès/);
  });

  it("says when no shop has ever listed the book", async () => {
    await renderPage({ ...seeded, listing: null }, null);
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByText(messages.book.noListing)).toBeInTheDocument();
  });

  it("renders the 404 page for an unknown book", async () => {
    await expect(renderPage(null)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalledOnce();
  });

  describe("the heart (story 06-06)", () => {
    const READER = { id: "u1", name: "Aïcha Ngono", email: "aicha@example.com", roles: ["READER"] };
    /** One heart per width: the phone's on the cover, the computer's beside the title. */
    const hearts = () => screen.getAllByRole("button", { name: /mon étagère/ });

    it("signed out: off, nothing asked of the shelf, a tap opens the sign-in back to this copy", async () => {
      await renderPage(seeded);
      expect(readKept).not.toHaveBeenCalled();
      const [phone, desktop] = hearts();
      expect(hearts()).toHaveLength(2);
      expect(phone!.closest('[data-slot="book-stand"]')).not.toBeNull();
      expect(phone).toHaveClass("desktop:hidden");
      expect(desktop!.closest('[data-slot="title-row"]')).not.toBeNull();
      expect(desktop).toHaveClass("hidden", "desktop:inline-flex");
      for (const heart of hearts()) {
        expect(heart).toHaveAccessibleName("Garder sur mon étagère");
        expect(heart).toHaveAttribute("aria-pressed", "false");
      }
      fireEvent.click(desktop!);
      expect(fetchMock).not.toHaveBeenCalled();
      const target = new URL(push.mock.calls[0]![0] as string, "https://binah.test");
      expect(target.searchParams.get("modal")).toBe("login");
      expect(target.searchParams.get("next")).toBe(`/books/les-impatientes?listing=${ID}`);
    });

    it("signed in: the first state comes from the server, for the copy shown", async () => {
      getSessionUser.mockResolvedValue(READER);
      readKept.mockResolvedValue(true);
      await renderPage(seeded);
      expect(readKept).toHaveBeenCalledWith(ID);
      // A toggle: its name stays the same, `aria-pressed` alone says it is on (WAI-ARIA APG).
      for (const heart of hearts()) {
        expect(heart).toHaveAccessibleName("Garder sur mon étagère");
        expect(heart).toHaveAttribute("aria-pressed", "true");
      }
    });

    it("a tap turns both hearts at once and keeps the copy; refused, both turn back with a toast", async () => {
      getSessionUser.mockResolvedValue(READER);
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 201 }));
      await renderPage(seeded);
      fireEvent.click(hearts()[0]!);
      for (const heart of hearts()) expect(heart).toHaveAttribute("aria-pressed", "true");
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      expect(fetchMock.mock.calls[0]![0]).toBe(`/api/v1/shelf/${ID}`);
      expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: "PUT" });

      fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
      fireEvent.click(hearts()[1]!);
      for (const heart of hearts()) expect(heart).toHaveAttribute("aria-pressed", "false");
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.shelf.errors.failed));
      for (const heart of hearts()) expect(heart).toHaveAttribute("aria-pressed", "true");
    });

    it("two quick taps: one request at a time, the last tap is what the server ends with", async () => {
      getSessionUser.mockResolvedValue(READER);
      let answerPut!: (res: Response) => void;
      fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (answerPut = resolve)));
      fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
      await renderPage(seeded);

      fireEvent.click(hearts()[0]!);
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: "PUT" });
      // Un-kept while the PUT is still on its way: no DELETE racing it.
      fireEvent.click(hearts()[1]!);
      for (const heart of hearts()) expect(heart).toHaveAttribute("aria-pressed", "false");
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(fetchMock).toHaveBeenCalledTimes(1);

      // The PUT lands, then the DELETE goes: the server ends with the last tap.
      answerPut(new Response(null, { status: 201 }));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      expect(fetchMock.mock.calls[1]![1]).toMatchObject({ method: "DELETE" });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(fetchMock).toHaveBeenCalledTimes(2);
      for (const heart of hearts()) expect(heart).toHaveAttribute("aria-pressed", "false");
      expect(toast.error).not.toHaveBeenCalled();
    });

    it("three quick taps back to on: the PUT in flight is enough, nothing more is sent", async () => {
      getSessionUser.mockResolvedValue(READER);
      let answerPut!: (res: Response) => void;
      fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (answerPut = resolve)));
      await renderPage(seeded);

      fireEvent.click(hearts()[0]!);
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      fireEvent.click(hearts()[0]!);
      fireEvent.click(hearts()[0]!);
      for (const heart of hearts()) expect(heart).toHaveAttribute("aria-pressed", "true");

      answerPut(new Response(null, { status: 201 }));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(fetchMock).toHaveBeenCalledTimes(1);
      for (const heart of hearts()) expect(heart).toHaveAttribute("aria-pressed", "true");
    });

    it("no heart without a copy", async () => {
      getSessionUser.mockResolvedValue(READER);
      await renderPage({ ...seeded, listing: null }, null);
      expect(screen.queryAllByRole("button", { name: /mon étagère/ })).toEqual([]);
      expect(readKept).not.toHaveBeenCalled();
    });
  });
});
