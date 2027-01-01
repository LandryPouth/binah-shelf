import type { SearchResults } from "@binah/openapi-client";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";

const searchListings = vi.fn();
vi.mock("@/lib/search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/search")>()),
  searchListings: (q: string, page: number) => searchListings(q, page),
}));
vi.mock("@/lib/api", () => ({ visitorApi: async () => ({}) }));
// The page hands the grid its client messages (next-intl/server); here the test's provider has them all.
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: React.ReactNode }) => children }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const { default: SearchPage } = await import("@/app/[locale]/(reader)/search/page");

/** Two books: « Une vie de boy » at two shops, « Chemin d’Europe » at one (story 04-10: one card per book). */
const results: SearchResults = {
  query: "Oyono",
  page: 1,
  pageSize: 24,
  total: 2,
  shops: 3,
  next: null,
  items: [
    { slug: "une-vie-de-boy", title: "Une vie de boy", author: "Ferdinand Oyono", photoUrl: null, photoIsCover: false, shopsCount: 2, minPriceXaf: 3000, matchedAlias: null, titleLanguage: null, languages: ["fr"] },
    {
      slug: "chemin-d-europe",
      title: "Chemin d’Europe",
      author: "Ferdinand Oyono",
      photoUrl: "/seed/listings/open-book-apples.webp",
      photoIsCover: false,
      shopsCount: 1,
      minPriceXaf: 2800,
      matchedAlias: null, titleLanguage: null,
      languages: ["fr"],
    },
  ],
  facets: null,
};

async function renderPage(params: { q?: string; page?: string }) {
  const element = await SearchPage({ searchParams: Promise.resolve(params) });
  return render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      {element}
    </NextIntlClientProvider>,
  );
}

describe("/search", () => {
  beforeEach(() => {
    searchListings.mockReset();
    refresh.mockClear();
  });

  it("cards link to the book, one per book, with its shops and lowest price (story 04-10)", async () => {
    searchListings.mockResolvedValue(results);
    await renderPage({ q: "  Oyono " });

    expect(searchListings).toHaveBeenCalledWith("Oyono", 1);
    // One title per width (the phone's head scrolls away, the computer's sits in the band), each hidden at the other width.
    const titles = screen.getAllByRole("heading", { level: 1 });
    expect(titles).toHaveLength(2);
    for (const title of titles) expect(title).toHaveTextContent("Résultats pour « Oyono »");
    expect(titles[0]!.closest("[data-slot=search-phone-head]")).toHaveClass("desktop:hidden");
    expect(titles[1]!.closest("[data-slot=search-band]")).not.toBeNull();
    // The header counts books (board Recherche: « 7 livres dans 7 boutiques »; phone « 7 livres · 7 boutiques »).
    expect(screen.getByText(/dans 3 boutiques/)).toHaveTextContent("2 livres dans 3 boutiques");
    expect(screen.getByText("2 livres · 3 boutiques")).toBeInTheDocument();
    expect(screen.getByText("Seuls les livres en stock sont affichés")).toBeInTheDocument();

    // One item per book: the book at two shops is one link, to its page with every offer.
    const list = screen.getByRole("list", { name: "Livres trouvés" });
    const links = within(list).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/books/une-vie-de-boy", "/books/chemin-d-europe"]);
    const offers = (link: HTMLElement) => link.querySelector("[data-slot=book-offers]")!.textContent!.replace(/\s+/g, " ");
    expect(offers(links[0]!)).toBe("2 boutiques · dès 3 000 F");
    expect(offers(links[1]!)).toBe("1 boutique · 2 800 F");
    // A card names no shop and no condition: the book page lists them.
    expect(within(links[0]!).queryByText(/Mokolo|Bon état|Neuf/)).not.toBeInTheDocument();
    // Without a seller's photo the cover is generated from the title, never a stock image.
    expect(links[0]!.querySelector('[data-cover="generated"]')).not.toBeNull();
    // Two books fit one page: nothing more to load, so neither the footer hold nor the end line.
    expect(document.querySelector("[data-footer-held]")).toBeNull();
    expect(screen.queryByText(/Vous avez vu/)).not.toBeInTheDocument();
  });

  it("a book whose cheapest copy has a photo shows it, the others a generated cover", async () => {
    searchListings.mockResolvedValue(results);
    await renderPage({ q: "Oyono" });
    const links = within(screen.getByRole("list", { name: "Livres trouvés" })).getAllByRole("link");

    // The photo says nothing the title does not (review P3-4): alt="" and the tag out of the
    // name, so the link's accessible name starts with the book's title.
    const photo = links[1]!.querySelector('[data-cover="photo"] img')!;
    expect(photo).toHaveAttribute("alt", "");
    expect(photo).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(photo).toHaveAttribute("src", "/seed/listings/open-book-apples.webp");
    expect(links[1]!.querySelector('[data-cover="photo"]')).not.toBeNull();
    expect(links[0]!.querySelector('[data-cover="generated"]')).not.toBeNull();

    const slot = (link: HTMLElement, name: string) => [...link.querySelectorAll(`[data-slot="${name}"]`)];
    expect(slot(links[1]!, "photo-tag").map((tag) => tag.textContent)).toEqual(["Photo de l’exemplaire"]);
    expect(slot(links[1]!, "photo-tag")[0]).toHaveAttribute("aria-hidden", "true");
    expect(links[1]).toHaveAccessibleName(/^Chemin d’Europe/);
    expect(links[1]).not.toHaveAccessibleName(/Photo de l’exemplaire/);
    expect(links[0]).toHaveAccessibleName(/^Une vie de boy/);
    expect(slot(links[0]!, "photo-tag")).toEqual([]);
    // Mobile row: no room on the 58 px picture, so a short « Photo » chip under the shops.
    expect(slot(links[1]!, "photo-chip").map((tag) => tag.textContent)).toEqual(["Photo"]);
    expect(slot(links[0]!, "photo-chip")).toEqual([]);
    // The card's keyboard focus is the shell's accent ring.
    expect(links[0]!.className).toContain("focus-visible:ring-accent");
  });

  it("a book showing its edition's cover: the cover, without « Photo de l’exemplaire » nor « Photo » (story 15-01)", async () => {
    const cover = "https://res.cloudinary.com/binah/image/upload/v1/binah-shelf/covers/9782070360024";
    searchListings.mockResolvedValue({ ...results, items: [{ ...results.items[1]!, photoUrl: cover, photoIsCover: true }] });
    await renderPage({ q: "Oyono" });
    const [link] = within(screen.getByRole("list", { name: "Livres trouvés" })).getAllByRole("link");
    expect(link!.querySelector('[data-cover="photo"] img')).toHaveAttribute("src", cover);
    expect(link!.querySelectorAll('[data-slot="photo-tag"], [data-slot="photo-chip"]')).toHaveLength(0);
    expect(link).toHaveAccessibleName(/^Chemin d’Europe/);
  });

  it("a link that only changes the page or the query starts the grid again from the new results", async () => {
    const second = { ...results, page: 2, total: 50, items: [results.items[1]!] };
    searchListings.mockResolvedValue(second);
    const view = await renderPage({ q: "Oyono", page: "2" });
    expect(within(screen.getByRole("list", { name: "Livres trouvés" })).getAllByRole("link")).toHaveLength(1);

    // Next keeps the page mounted when only the search params change: same tree, new results.
    searchListings.mockResolvedValue({ ...results, total: 50 });
    const element = await SearchPage({ searchParams: Promise.resolve({ q: "Oyono", page: "1" }) });
    view.rerender(
      <NextIntlClientProvider locale="fr" messages={messages}>
        {element}
      </NextIntlClientProvider>,
    );
    const titles = within(screen.getByRole("list", { name: "Livres trouvés" }))
      .getAllByRole("link")
      .map((link) => link.querySelector("p")!.textContent);
    expect(titles).toEqual(["Une vie de boy", "Chemin d’Europe"]);
    expect(screen.queryByRole("link", { name: "← Résultats précédents" })).not.toBeInTheDocument();

    // Same page number, another query (the bar's field on /search): the grid starts again too.
    const beti = {
      ...results,
      query: "Beti",
      total: 1,
      items: [
        { ...results.items[0]!, slug: "ville-cruelle", title: "Ville cruelle", author: "Mongo Beti" },
      ],
    };
    searchListings.mockResolvedValue(beti);
    const other = await SearchPage({ searchParams: Promise.resolve({ q: "Beti", page: "1" }) });
    view.rerender(
      <NextIntlClientProvider locale="fr" messages={messages}>
        {other}
      </NextIntlClientProvider>,
    );
    const betiTitles = within(screen.getByRole("list", { name: "Livres trouvés" }))
      .getAllByRole("link")
      .map((link) => link.querySelector("p")!.textContent);
    expect(betiTitles).toEqual(["Ville cruelle"]);
  });

  it("a page number past the API's bound asks for the last page the API serves", async () => {
    searchListings.mockResolvedValue({ ...results, page: 1000, total: 3, items: [] });
    await renderPage({ q: "Oyono", page: "5000" });
    expect(searchListings).toHaveBeenCalledWith("Oyono", 1000);
  });

  it("a page past the last one leads back to page 1", async () => {
    searchListings.mockResolvedValue({ ...results, page: 5, total: 30, items: [] });
    await renderPage({ q: "Oyono", page: "5" });
    expect(screen.getByRole("heading", { level: 1, name: "Il n’y a que 2 pages pour « Oyono »." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Revenir à la page 1" })).toHaveAttribute("href", "/search?q=Oyono&page=1");
    expect(screen.queryByText(/Page 5 sur/)).not.toBeInTheDocument();
  });

  it("a page opened by its address starts there, with a link to the results before it", async () => {
    searchListings.mockResolvedValue({ ...results, page: 2, total: 50 });
    await renderPage({ q: "Oyono", page: "2" });
    expect(searchListings).toHaveBeenCalledWith("Oyono", 2);
    expect(screen.getByRole("link", { name: "← Résultats précédents" })).toHaveAttribute("href", "/search?q=Oyono&page=1");
    expect(screen.queryByText(/Page 2 sur/)).not.toBeInTheDocument();
  });

  it("empty and error states", async () => {
    searchListings.mockResolvedValue({ ...results, query: "zzzz", total: 0, shops: 0, items: [] });
    const empty = await renderPage({ q: "zzzz" });
    expect(screen.getByRole("heading", { level: 1, name: "Aucun livre en stock pour « zzzz »." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Nouvelle recherche" })).toHaveAttribute("href", "/search");
    empty.unmount();

    searchListings.mockRejectedValue(new Error("GET /v1/search failed with status 503"));
    await renderPage({ q: "Oyono" });
    expect(screen.getByRole("heading", { level: 1, name: "Quelque chose a coincé de notre côté." })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("without a query the page is the search's start (idle page, story 06-05)", async () => {
    for (const q of [undefined, "", "   ", "a".repeat(101)]) {
      const view = await renderPage(q === undefined ? {} : { q });
      expect(screen.getByRole("heading", { level: 1, name: "Chercher" })).toBeInTheDocument();
      expect(screen.getByRole("navigation", { name: "Suggestions" })).toBeInTheDocument();
      view.unmount();
    }
    expect(searchListings).not.toHaveBeenCalled();
  });
});
