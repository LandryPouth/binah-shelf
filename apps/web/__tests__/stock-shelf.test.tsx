import type { MyListing } from "@binah/openapi-client";
import { coverStyle } from "@binah/ui/components/book-cover";
import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MyBooks } from "@/components/seller/my-books";
import { renderWithIntl } from "./intl";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/seller/books" }));

let n = 0;
/** A copy as the API answers it: `stockState` is the API's, never recomputed by the page. */
function listing(title: string, quantity: number, stockState: MyListing["stockState"], priceXaf = 5500): MyListing {
  n += 1;
  const status = stockState === "OFF_SALE" ? "DRAFT" : "PUBLISHED";
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    status,
    state: status === "DRAFT" ? "DRAFT" : quantity === 0 ? "SOLD_OUT" : "ONLINE",
    condition: "NEW",
    priceXaf,
    quantity,
    reservedQuantity: 0,
    lowStockThreshold: 1,
    stockState,
    description: null,
    otherTitle: null,
    sellerRef: null,
    publishedAt: status === "DRAFT" ? null : "2026-12-02T10:00:00.000Z",
    createdAt: "2026-12-02T10:00:00.000Z",
    deletable: false,
    book: { slug: `livre-${n}`, title, author: "Gaël Faye", language: "fr", rayon: "ROMANS" },
    edition: { id: `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`, publisher: "Grasset", format: "BROCHE", publishedYear: 2016, isbn: null, pages: 220 },
    useEditionCover: false,
    removal: null,
    photos: [],
  };
}

/** The criterion's shop: 1 copy « Stock bas », 1 « Épuisé », 3 in stock, a draft at 2. */
const SHOP = [
  listing("Petit Pays", 1, "LOW", 5500),
  listing("Le Ventre de l'Atlantique", 0, "SOLD_OUT", 6000),
  listing("Munyal", 3, "IN_STOCK", 7500),
  listing("Une vie de boy", 2, "OFF_SALE", 9000),
];
/** As the API counts the published copies: 3 × 7 500 F + 1 × 5 500 F, the draft left out. */
const SUMMARY = { low: 1, soldOut: 1, reserved: 0, copies: 4, titles: 2, valueXaf: 28_000 };

const shelf = () => screen.getByRole("list", { name: "Vos livres vus de profil, avec la quantité" });
const spines = () => within(shelf()).getAllByRole("link");

describe("« Mes livres »: the totals and the shelf view (story 05-05)", () => {
  it("the eyebrow reads the summary's totals above the title; no « Scanner »", () => {
    renderWithIntl(<MyBooks items={SHOP} filter="tout" summary={SUMMARY} />);
    const eyebrow = document.querySelector("[data-slot=stock-totals]")!;
    expect(eyebrow).toHaveTextContent(/^4 exemplaires · 2 titres · valeur 28\s000\sF$/);
    // The amount as packages/shared formats it, narrow no-break spaces included.
    expect(eyebrow.textContent).toContain("28 000 F");
    // Over the page's title, in the head.
    const title = screen.getByRole("heading", { level: 1, name: "Mes livres" });
    expect(eyebrow.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Scanner/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Scanner/ })).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/Scanner/);
  });

  it("one and many: the plural, and nothing when the summary did not come", () => {
    const { unmount } = renderWithIntl(<MyBooks items={SHOP} filter="tout" summary={{ ...SUMMARY, copies: 1, titles: 1, valueXaf: 1_984_000 }} />);
    expect(document.querySelector("[data-slot=stock-totals]")).toHaveTextContent(/^1 exemplaire · 1 titre · valeur 1\s984\s000\sF$/);
    unmount();
    renderWithIntl(<MyBooks items={SHOP} filter="tout" summary={null} />);
    expect(document.querySelector("[data-slot=stock-totals]")).not.toBeInTheDocument();
    // The shelf does not need the summary.
    expect(spines()).toHaveLength(4);
  });

  it("each spine: its cover colour, its label, a blue badge when « Stock bas », dashed and dimmed when « Épuisé »", () => {
    renderWithIntl(<MyBooks items={SHOP} filter="tout" summary={SUMMARY} />);
    const [low, out, inStock, draft] = spines();
    expect(spines().map((spine) => spine.getAttribute("aria-label"))).toEqual([
      "Petit Pays, 1 en stock",
      "Le Ventre de l'Atlantique, 0 en stock",
      "Munyal, 3 en stock",
      "Une vie de boy, 2 en stock",
    ]);
    const badge = (spine: HTMLElement) => spine.querySelector("[data-slot=shelf-badge]")!;
    // The spine's look is its inner layer's; the link itself is never dimmed nor coloured (review P2-3).
    const body = (spine: HTMLElement) => spine.querySelector("[data-slot=shelf-spine-body]")!;
    // « Stock bas »: the accent badge (the board's `.low`), on the book's own colour.
    expect(badge(low!)).toHaveClass("bg-accent", "text-surface");
    expect(badge(low!)).toHaveTextContent("1");
    expect(body(low!)).toHaveClass(coverStyle("Petit Pays").surface);
    // « Épuisé »: no colour, a dashed edge, dimmed (the board's `.zero`); its badge stays glass.
    expect(body(out!)).toHaveClass("border-dashed", "opacity-35", "bg-transparent");
    expect(body(out!)).not.toHaveClass(coverStyle("Le Ventre de l'Atlantique").surface);
    expect(badge(out!)).toHaveClass("glass");
    expect(badge(out!)).toHaveTextContent("0");
    // The dimming stays on the layer: the badge's number and the link's focus ring keep full strength.
    expect(out).not.toHaveClass("opacity-35");
    expect(badge(out!).closest("[class*=opacity-]")).toBeNull();
    expect(out).toHaveClass("focus-visible:ring-2", "focus-visible:ring-accent");
    // In stock, and a draft: the glass badge, the cover's colour, never dashed.
    for (const [spine, title] of [
      [inStock!, "Munyal"],
      [draft!, "Une vie de boy"],
    ] as const) {
      expect(badge(spine)).toHaveClass("glass");
      expect(badge(spine)).not.toHaveClass("bg-accent");
      expect(body(spine)).toHaveClass(coverStyle(title).surface);
      expect(body(spine)).not.toHaveClass("border-dashed");
    }
    // Every badge but « Stock bas » is glass alone: no default variant's `bg-primary` under it, which
    // Tailwind orders after `glass` and would paint them all in the accent (review P1-1).
    for (const spine of [out!, inStock!, draft!]) {
      expect(badge(spine)).toHaveAttribute("data-variant", "glass");
      expect(badge(spine).className).not.toMatch(/(^|\s)bg-primary(\s|$)/);
      expect(badge(spine)).not.toHaveClass("bg-primary");
    }
    // A light hover: the spine's edge grows stronger, in the ink token.
    for (const spine of spines()) expect(body(spine)).toHaveClass("group-hover/spine:ring-2", "group-hover/spine:ring-ink");
    // The heights vary, as on the board.
    expect(new Set(spines().map((spine) => spine.style.height)).size).toBeGreaterThan(1);
  });

  it("the « Stock bas » chip keeps only those spines; a spine leads to its row", () => {
    const { unmount } = renderWithIntl(<MyBooks items={SHOP} filter="tout" summary={SUMMARY} />);
    const chip = within(screen.getByRole("navigation", { name: "Filtrer mes livres" })).getByRole("link", { name: "Stock bas · 1" });
    expect(chip).toHaveAttribute("href", "/seller/books?filtre=stock-bas");
    // A spine's href is only its row's anchor: no path nor query, so the page keeps its `?filtre=`
    // and the browser scrolls to the row, clear of the sticky bar, and moves the focus to it.
    for (const [index, spine] of spines().entries()) {
      const book = SHOP[index]!;
      expect(spine).toHaveAttribute("href", `#livre-${book.id}`);
      const target = document.getElementById(`livre-${book.id}`);
      expect(target).not.toBeNull();
      expect(target).toHaveAttribute("data-slot", "book-row");
      expect(target).toHaveClass("scroll-mt-24");
      expect(target).toHaveAttribute("tabindex", "-1");
      expect(target).toHaveTextContent(book.book.title);
    }
    const heightOfPetitPays = spines()[0]!.style.height;
    unmount();

    // The chip tapped: the page at `?filtre=stock-bas`.
    renderWithIntl(<MyBooks items={SHOP} filter="stock-bas" summary={SUMMARY} />);
    expect(spines().map((spine) => spine.getAttribute("aria-label"))).toEqual(["Petit Pays, 1 en stock"]);
    // Under the filter too, the href is the bare anchor: following it keeps `?filtre=stock-bas`.
    expect(spines()[0]).toHaveAttribute("href", `#livre-${SHOP[0]!.id}`);
    // A book keeps its height whatever the filter.
    expect(spines()[0]!.style.height).toBe(heightOfPetitPays);
  });

  it("two copies of one title: each spine's name tells them apart, in the same shape", () => {
    const neuf = listing("L'Aventure ambiguë", 2, "IN_STOCK");
    const bon = { ...listing("L'Aventure ambiguë", 1, "LOW"), condition: "GOOD" as const };
    const bonAutre = {
      ...listing("L'Aventure ambiguë", 3, "IN_STOCK"),
      condition: "GOOD" as const,
      edition: { ...neuf.edition, id: "22222222-2222-4222-8222-000000000001", publisher: "Julliard", publishedYear: 1961 },
    };
    renderWithIntl(<MyBooks items={[neuf, bon, bonAutre, ...SHOP]} filter="tout" summary={SUMMARY} />);
    const labels = spines().map((spine) => spine.getAttribute("aria-label"));
    expect(labels.slice(0, 3)).toEqual([
      "L'Aventure ambiguë (Neuf), 2 en stock",
      "L'Aventure ambiguë (Bon état, Grasset 2016), 1 en stock",
      "L'Aventure ambiguë (Bon état, Julliard 1961), 3 en stock",
    ]);
    expect(new Set(labels).size).toBe(labels.length);
    // A title alone on the shelf keeps its plain name.
    expect(labels[3]).toBe("Petit Pays, 1 en stock");
  });

  it("40 books: the shelf scrolls sideways in its own area, the page does not", () => {
    const many = Array.from({ length: 40 }, (_, i) => listing(`Livre ${i + 1}`, (i % 4) + 1, "IN_STOCK"));
    renderWithIntl(<MyBooks items={many} filter="tout" summary={SUMMARY} />);
    expect(spines()).toHaveLength(40);
    // The spines sit in a horizontal ScrollArea's viewport, which scrolls sideways only: the
    // list takes its own width (`w-max`), the area the page's (`w-full`), each spine never shrinks.
    const viewport = shelf().closest<HTMLElement>("[data-slot=scroll-area-viewport]")!;
    expect(viewport).not.toBeNull();
    expect(viewport.style.overflowX).toBe("scroll");
    expect(viewport.style.overflowY).toBe("hidden");
    expect(viewport.closest("[data-slot=scroll-area]")).toHaveClass("w-full");
    expect(shelf()).toHaveClass("w-max", "min-w-full");
    for (const spine of spines()) expect(spine).toHaveClass("flex-none");
    // 390 px: 170 px high, 30 px spines; 1440 px: 230 px, 42 px.
    expect(shelf()).toHaveClass("h-[170px]", "desktop:h-[230px]");
    expect(spines()[0]).toHaveClass("w-7.5", "desktop:w-10.5");
  });

  it("no book in the filter: no shelf", () => {
    renderWithIntl(<MyBooks items={SHOP} filter="reserves" summary={SUMMARY} />);
    expect(screen.queryByRole("list", { name: "Vos livres vus de profil, avec la quantité" })).not.toBeInTheDocument();
  });
});
