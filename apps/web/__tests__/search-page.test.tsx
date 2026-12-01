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

const { default: SearchPage } = await import("@/app/(reader)/search/page");

const results: SearchResults = {
  query: "Oyono",
  page: 1,
  pageSize: 24,
  total: 3,
  books: 2,
  shops: 2,
  next: null,
  items: [
    {
      listingId: "11111111-1111-4111-8111-111111111111",
      book: { slug: "une-vie-de-boy", title: "Une vie de boy", author: "Ferdinand Oyono" },
      store: { slug: "kiosque-mokolo", name: "Kiosque Mokolo", district: "Mokolo" },
      condition: "GOOD",
      photoUrl: null,
      priceXaf: 3000,
    },
    {
      listingId: "22222222-2222-4222-8222-222222222222",
      book: { slug: "une-vie-de-boy", title: "Une vie de boy", author: "Ferdinand Oyono" },
      store: { slug: "page-237", name: "Page 237", district: "Bastos" },
      condition: "NEW",
      photoUrl: null,
      priceXaf: 4500,
    },
    {
      listingId: "33333333-3333-4333-8333-333333333333",
      book: { slug: "chemin-d-europe", title: "Chemin d’Europe", author: "Ferdinand Oyono" },
      store: { slug: "les-bouquins-d-essos", name: "Les Bouquins d’Essos", district: "Essos" },
      condition: "ACCEPTABLE",
      photoUrl: "/seed/listings/open-book-apples.webp",
      priceXaf: 2800,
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

  it("cards link to the copy", async () => {
    searchListings.mockResolvedValue(results);
    await renderPage({ q: "  Oyono " });

    expect(searchListings).toHaveBeenCalledWith("Oyono", 1);
    // One title per width (the phone's head scrolls away, the computer's sits in the band), each hidden at the other width.
    const titles = screen.getAllByRole("heading", { level: 1 });
    expect(titles).toHaveLength(2);
    for (const title of titles) expect(title).toHaveTextContent("Résultats pour « Oyono »");
    expect(titles[0]!.closest("[data-slot=search-phone-head]")).toHaveClass("desktop:hidden");
    expect(titles[1]!.closest("[data-slot=search-band]")).not.toBeNull();
    expect(screen.getByText(/exemplaires dans/)).toHaveTextContent("2 livres · 3 exemplaires dans 2 boutiques");
    expect(screen.getByText("Seuls les livres en stock sont affichés")).toBeInTheDocument();

    // One item per copy: the same book at two shops is two links, each naming its shop.
    const list = screen.getByRole("list", { name: "Exemplaires trouvés" });
    const links = within(list).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/books/une-vie-de-boy?listing=11111111-1111-4111-8111-111111111111",
      "/books/une-vie-de-boy?listing=22222222-2222-4222-8222-222222222222",
      "/books/chemin-d-europe?listing=33333333-3333-4333-8333-333333333333",
    ]);
    // Each copy names its shop and where it is (story 06-02), once, on its own line.
    expect(within(links[0]!).getByText("Kiosque Mokolo · Mokolo")).toHaveAttribute("data-slot", "listing-place");
    expect(within(links[0]!).getAllByText("Bon état").length).toBeGreaterThan(0);
    expect(within(links[1]!).getAllByText("Neuf").length).toBeGreaterThan(0);
    expect(within(links[1]!).getAllByText("4 500 F").length).toBeGreaterThan(0);
    // Without a seller's photo the cover is generated from the title, never a stock image.
    expect(links[0]!.querySelector('[data-cover="generated"]')).not.toBeNull();
    // Three copies fit one page: nothing more to load, so neither the footer hold nor the end line.
    expect(document.querySelector("[data-footer-held]")).toBeNull();
    expect(screen.queryByText(/Vous avez vu/)).not.toBeInTheDocument();
  });

  it("a copy with the seller's photo shows it, the others a generated cover; « Neuf » only on new copies", async () => {
    searchListings.mockResolvedValue(results);
    await renderPage({ q: "Oyono" });
    const links = within(screen.getByRole("list", { name: "Exemplaires trouvés" })).getAllByRole("link");

    const photo = within(links[2]!).getByRole("img", { name: "Photo d’un exemplaire" });
    expect(photo).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(photo).toHaveAttribute("src", "/seed/listings/open-book-apples.webp");
    expect(links[2]!.querySelector('[data-cover="photo"]')).not.toBeNull();
    expect(within(links[2]!).getByText("Photo de l’exemplaire")).toBeInTheDocument();
    for (const link of links.slice(0, 2)) {
      expect(link.querySelector('[data-cover="generated"]')).not.toBeNull();
      expect(within(link).queryByText("Photo de l’exemplaire")).not.toBeInTheDocument();
    }

    // The tile's tags: « Neuf » on the new copy only, beside the price, never over the cover
    // (where it hid the generated cover's title); the photo label over the photo.
    const slot = (link: HTMLElement, name: string) => [...link.querySelectorAll(`[data-slot="${name}"]`)];
    expect(slot(links[1]!, "new-tag").map((tag) => tag.textContent)).toEqual(["Neuf"]);
    expect(slot(links[1]!, "new-tag")[0]!.closest('[data-slot="book-cover"]')).toBeNull();
    expect(slot(links[1]!, "new-tag")[0]!.parentElement!.textContent).toMatch(/4\s500/u);
    expect(slot(links[0]!, "new-tag")).toEqual([]);
    expect(slot(links[2]!, "new-tag")).toEqual([]);
    expect(slot(links[2]!, "photo-tag").map((tag) => tag.textContent)).toEqual(["Photo de l’exemplaire"]);
    // Mobile row: no room on the 58 px picture, so a short « Photo » chip beside the condition.
    expect(slot(links[2]!, "photo-chip").map((tag) => tag.textContent)).toEqual(["Photo"]);
    expect(slot(links[0]!, "photo-chip")).toEqual([]);
    // The card's keyboard focus is the shell's accent ring.
    expect(links[0]!.className).toContain("focus-visible:ring-accent");
  });

  it("a link that only changes the page or the query starts the grid again from the new results", async () => {
    const second = { ...results, page: 2, total: 50, items: [results.items[2]!] };
    searchListings.mockResolvedValue(second);
    const view = await renderPage({ q: "Oyono", page: "2" });
    expect(within(screen.getByRole("list", { name: "Exemplaires trouvés" })).getAllByRole("link")).toHaveLength(1);

    // Next keeps the page mounted when only the search params change: same tree, new results.
    searchListings.mockResolvedValue({ ...results, total: 50 });
    const element = await SearchPage({ searchParams: Promise.resolve({ q: "Oyono", page: "1" }) });
    view.rerender(
      <NextIntlClientProvider locale="fr" messages={messages}>
        {element}
      </NextIntlClientProvider>,
    );
    const titles = within(screen.getByRole("list", { name: "Exemplaires trouvés" }))
      .getAllByRole("link")
      .map((link) => link.querySelector("p")!.textContent);
    expect(titles).toEqual(["Une vie de boy", "Une vie de boy", "Chemin d’Europe"]);
    expect(screen.queryByRole("link", { name: "← Résultats précédents" })).not.toBeInTheDocument();

    // Same page number, another query (the bar's field on /search): the grid starts again too.
    const beti = {
      ...results,
      query: "Beti",
      total: 1,
      items: [
        {
          ...results.items[0]!,
          listingId: "44444444-4444-4444-8444-444444444444",
          book: { slug: "ville-cruelle", title: "Ville cruelle", author: "Mongo Beti" },
        },
      ],
    };
    searchListings.mockResolvedValue(beti);
    const other = await SearchPage({ searchParams: Promise.resolve({ q: "Beti", page: "1" }) });
    view.rerender(
      <NextIntlClientProvider locale="fr" messages={messages}>
        {other}
      </NextIntlClientProvider>,
    );
    const betiTitles = within(screen.getByRole("list", { name: "Exemplaires trouvés" }))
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
    searchListings.mockResolvedValue({ ...results, query: "zzzz", total: 0, books: 0, shops: 0, items: [] });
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
