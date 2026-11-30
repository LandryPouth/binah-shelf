import type { HomeData, SearchItem } from "@binah/openapi-client";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";

const getHome = vi.fn<() => Promise<HomeData>>();
vi.mock("@/lib/home", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/home")>()),
  getHome: () => getHome(),
}));
vi.mock("@/lib/api", () => ({ api: {} }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const { default: HomePage } = await import("@/app/(reader)/page");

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
      priceXaf: 2000 + index * 100,
    };
  });
}

function home({ count = 12, thisWeek = true, example = true, stores = true }: { count?: number; thisWeek?: boolean; example?: boolean; stores?: boolean } = {}): HomeData {
  const items = copies(count);
  return {
    shelf: items.slice(0, 6).map((item) => item.book),
    arrivals: { thisWeek, items },
    example: example ? (items.find((item) => item.condition !== "NEW") ?? null) : null,
    stores: stores
      ? [
          { slug: "page-237", name: "Page 237", district: "Bastos", inStock: 14 },
          { slug: "kiosque-mokolo", name: "Kiosque Mokolo", district: "Mokolo", inStock: 3 },
        ]
      : [],
  };
}

async function renderHome() {
  const element = await HomePage();
  return render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      {element}
    </NextIntlClientProvider>,
  );
}

const sectionTitles = () => screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);

describe("/ (public home)", () => {
  beforeEach(() => {
    getHome.mockReset();
    refresh.mockClear();
  });

  it("sections in the boards' order from the API", async () => {
    getHome.mockResolvedValue(home({ count: 5 }));
    await renderHome();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Tous les livres du pays, sur une seule étagère.");
    expect(screen.getByText("Livres neufs & d’occasion · Yaoundé et Douala")).toBeInTheDocument();
    expect(sectionTitles()).toEqual([
      "Fraîchement posés sur les étagères",
      "Vous voyez l’exemplaire, pas seulement le titre.",
      "Commander, sans envoyer dix messages",
      "Les libraires",
      "Bientôt : les libraires en vidéo, les sorties, la carte.",
      "Ouvrez votre boutique en une après-midi.",
    ]);

    // Every copy, shop and price comes from the API's data.
    const rail = screen.getByRole("list", { name: "Livres arrivés sur les étagères" });
    const cards = within(rail).getAllByRole("link");
    expect(cards).toHaveLength(5);
    expect(cards[0]).toHaveAttribute("href", "/books/livre-0?listing=00000000-0000-4000-8000-000000000000");
    expect(cards[0]).toHaveTextContent("Livre fictif 0");
    expect(cards[0]).toHaveTextContent("Page 237");
    expect(cards[0]).toHaveTextContent(/2\s000\sF/);

    const shops = screen.getByRole("heading", { name: "Les libraires" }).closest("section")!;
    expect(within(shops).getByRole("link", { name: /Page 237/ })).toHaveAttribute("href", "/stores/page-237");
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

    expect(screen.getByText("Phase 2")).toBeInTheDocument();
    expect(screen.getByText("10 % de commission, seulement sur les livres remis.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ouvrir ma boutique" })).toHaveAttribute("href", "/seller");
  });

  it("hero search and chips link to search", async () => {
    getHome.mockResolvedValue(home());
    await renderHome();

    // The hero's own search, which the bar's waits for (epic 01), in a <search> landmark.
    const search = document.querySelector<HTMLFormElement>("search > form[data-hero-search]")!;
    expect(search).not.toBeNull();
    expect(search).toHaveAttribute("action", "/search");
    expect(search).toHaveAttribute("method", "get");
    const field = within(search).getByRole("searchbox", { name: "Rechercher un livre" });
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
    expect(within(screen.getByRole("list", { name: "Livres arrivés sur les étagères" })).getAllByRole("listitem")).toHaveLength(5);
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
    // No shelf, its room kept; no « Les libraires »; the principle without an example.
    expect(screen.queryByRole("list", { name: "L’étagère : des livres en stock" })).toBeNull();
    expect(container.querySelector("[data-slot=shelf-room]")).not.toBeNull();
    expect(screen.queryByRole("heading", { name: "Les libraires" })).toBeNull();
    expect(screen.getByRole("heading", { name: /Vous voyez l’exemplaire/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Voir ce livre" })).toBeNull();
    // Every list on the page has items.
    for (const list of screen.getAllByRole("list")) expect(within(list).queryAllByRole("listitem").length).toBeGreaterThan(0);
  });

  it("a few books: no shelf, and an example without a photo has no « Les photos » line", async () => {
    const data = home({ count: 2 });
    data.example = { ...data.arrivals.items[1]!, photoUrl: null };
    getHome.mockResolvedValue(data);
    await renderHome();
    expect(screen.queryByRole("list", { name: "L’étagère : des livres en stock" })).toBeNull();
    expect(screen.getByRole("link", { name: "Voir ce livre" })).toBeInTheDocument();
    expect(screen.queryByText("Les photos")).toBeNull();
  });

  it("the API down: static sections stay, the error state takes the data's place", async () => {
    getHome.mockRejectedValue(new Error("GET /v1/home failed with status 500"));
    await renderHome();
    expect(screen.getByRole("searchbox", { name: "Rechercher un livre" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Quelque chose a coincé de notre côté.");
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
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

    // Tab from the hero's search reaches the spines, each a link to its book (its default copy).
    spines[0]!.focus();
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
  });
});
