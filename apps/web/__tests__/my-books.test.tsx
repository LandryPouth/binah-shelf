import type { MyListing } from "@binah/openapi-client";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DraftSummary } from "@binah/openapi-client";
import { BookRow } from "@/components/seller/book-row";
import { MyBooks } from "@/components/seller/my-books";
import { PriceHint } from "@/components/seller/price-hint";
import { StockHistoryProvider } from "@/components/seller/stock-history";
import { chipsOf, readFilter } from "@/lib/my-books";
import { renderWithIntl } from "./intl";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push }), usePathname: () => "/seller/books" }));
const toastSuccess = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (...args: unknown[]) => toastSuccess(...args), error: vi.fn() } }));

let n = 0;
function listing(state: MyListing["state"], extra: Partial<MyListing> = {}): MyListing {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    status: state === "DRAFT" ? "DRAFT" : state === "WITHDRAWN" ? "WITHDRAWN" : "PUBLISHED",
    state,
    condition: "GOOD",
    priceXaf: 2500,
    quantity: state === "SOLD_OUT" ? 0 : 1,
    reservedQuantity: 0,
    // No alert (threshold 0), as the API would then answer: « Stock bas » is stock-alerts.test.tsx.
    lowStockThreshold: 0,
    stockState: state === "SOLD_OUT" ? "SOLD_OUT" : state === "ONLINE" ? "IN_STOCK" : "OFF_SALE",
    description: null,
    otherTitle: null,
    sellerRef: null,
    publishedAt: state === "DRAFT" ? null : "2026-12-02T10:00:00.000Z",
    createdAt: "2026-12-02T10:00:00.000Z",
    deletable: state === "DRAFT",
    book: { slug: `livre-${n}`, title: `Livre ${state}`, author: "Mongo Beti", language: "fr", rayon: "ROMANS" },
    edition: { id: `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`, publisher: "Clé", format: "POCHE", publishedYear: 1971, isbn: null, pages: 180 },
    useEditionCover: false,
    removal: null,
    photos: [{ id: `22222222-2222-4222-8222-${String(n).padStart(12, "0")}`, url: "https://res.cloudinary.com/x/image/upload/v1/a.jpg", isMain: false, tableOfContents: false }],
    ...extra,
  };
}

const ALL = (["DRAFT", "ONLINE", "SOLD_OUT", "WITHDRAWN"] as const).map((state) => listing(state));

let sent: Array<{ url: string; method?: string; body?: unknown }> = [];
function api(answer: (url: string, method: string) => Response = () => Response.json({ range: null })) {
  sent = [];
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input as string;
    const method = init?.method ?? "GET";
    sent.push({ url, method, body: init?.body ? JSON.parse(init.body as string) : undefined });
    return answer(url, method);
  });
}

beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
  toastSuccess.mockReset();
});
afterEach(() => vi.restoreAllMocks());

describe("« Mes livres » (story 04-06)", () => {
  it("every status; none names a pending or refused book sheet (story 04-08)", async () => {
    api(() => Response.json({ items: [], next: null }));
    // As the page renders it: inside its stock history (story 05-03).
    renderWithIntl(
      <StockHistoryProvider listings={ALL}>
        <MyBooks items={ALL} filter="tout" />
      </StockHistoryProvider>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Mes livres" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ajouter un livre" })).toHaveAttribute("href", "/seller/books/new");
    const rows = within(screen.getByRole("list", { name: "Mes livres" })).getAllByRole("listitem");
    const notes = rows.map((row) => row.querySelector("[data-slot=book-note]")!.firstChild!.textContent);
    expect(notes).toEqual(["Brouillon", "En ligne", "Épuisé", "Retiré"]);
    expect(document.body).not.toHaveTextContent(/vérification|refusée|En attente/);
    // The row: its condition, price and stock (a plain number). Its title opens the book's stock
    // history (story 05-03), whose footer « Modifier ce livre » leads to the edit view.
    expect(rows[1]).toHaveTextContent("Bon état");
    expect(rows[1]).toHaveTextContent(/2\s500\sF/);
    expect(rows[1]!.querySelector("[data-slot=stock-cell]")).toHaveTextContent("1");
    expect(rows[2]!.querySelector("[data-slot=stock-cell]")).toHaveTextContent("0");
    // Without the page's stock provider (the stepper and « Corriger un stock » are story 05-01's, stock-correction.test.tsx): a plain number, no panel. « Réservé » is story 05-02's column (« the reserved column » below).
    expect(screen.queryByRole("button", { name: /exemplaire/ })).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/Corriger un stock|Scanner/);
    expect(document.querySelector("[data-slot=stock-panel]")).toBeEmptyDOMElement();
    await userEvent.setup().click(within(rows[1]!).getByRole("button", { name: "Historique du stock de « Livre ONLINE »" }));
    const history = await screen.findByRole("dialog", { name: "Livre ONLINE" });
    expect(within(history).getByRole("link", { name: "Modifier ce livre" })).toHaveAttribute("href", `/seller/books/${ALL[1]!.id}`);
  });

  it("the chips count and filter, from the URL", () => {
    const used = listing("ONLINE", { condition: "NEW" });
    const items = [...ALL, used];
    expect(chipsOf(items, "tout").map(({ filter, count }) => [filter, count])).toEqual([
      ["tout", 5],
      // Story 05-04's stock chips, after « Tout » (stock-alerts.test.tsx).
      ["stock-bas", 0],
      ["epuises", 1],
      ["reserves", 0],
      ["occasion", 4],
      ["brouillons", 1],
      ["retires", 1],
    ]);
    // « En attente » and « Fiches refusées » are gone (story 04-08): their old URLs read « Tout ».
    expect(readFilter("en-attente")).toBe("tout");
    expect(readFilter("refusees")).toBe("tout");
    // A chip of this story shows only when it holds a copy; the board's six always.
    expect(chipsOf([used], "tout").map(({ filter }) => filter)).toEqual(["tout", "stock-bas", "epuises", "reserves", "occasion", "brouillons"]);
    expect(readFilter("retires")).toBe("retires");
    expect(readFilter(["brouillons", "x"])).toBe("brouillons");
    expect(readFilter("inconnu")).toBe("tout");
    expect(readFilter(undefined)).toBe("tout");

    renderWithIntl(<MyBooks items={items} filter="retires" />);
    const chips = within(screen.getByRole("navigation", { name: "Filtrer mes livres" })).getAllByRole("link");
    expect(chips.map((chip) => chip.textContent)).toEqual(["Tout · 5", "Stock bas · 0", "Épuisés · 1", "Réservés · 0", "Occasion · 4", "Brouillons · 1", "Retirés · 1"]);
    expect(chips.map((chip) => chip.getAttribute("href"))).toEqual([
      "/seller/books",
      "/seller/books?filtre=stock-bas",
      "/seller/books?filtre=epuises",
      "/seller/books?filtre=reserves",
      "/seller/books?filtre=occasion",
      "/seller/books?filtre=brouillons",
      "/seller/books?filtre=retires",
    ]);
    expect(chips[6]).toHaveAttribute("aria-current", "page");
    expect(within(screen.getByRole("list", { name: "Mes livres" })).getAllByRole("listitem")).toHaveLength(1);
  });

  it("no book yet: the page head stays above the empty state, both lead to « Ajouter un livre » (review P3-8)", () => {
    renderWithIntl(<MyBooks items={[]} filter="tout" />);
    const title = screen.getByRole("heading", { level: 1, name: "Mes livres" });
    const empty = screen.getByRole("heading", { level: 2, name: "Vous n'avez pas encore de livre en vente" });
    expect(title.compareDocumentPosition(empty) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const adds = screen.getAllByRole("link", { name: "Ajouter un livre" });
    expect(adds).toHaveLength(2);
    for (const add of adds) expect(add).toHaveAttribute("href", "/seller/books/new");
  });

  it("each cell of a row is named for a screen reader (review P3-8)", () => {
    renderWithIntl(<MyBooks items={[ALL[1]!]} filter="tout" />);
    const [row] = within(screen.getByRole("list", { name: "Mes livres" })).getAllByRole("listitem");
    const condition = row!.querySelector("[data-slot=condition-cell]")!;
    expect(within(condition as HTMLElement).getByText("État : Bon état")).toHaveClass("sr-only");
    expect(condition.querySelector("[aria-hidden=true]")).toHaveTextContent("Bon état");
    const price = row!.querySelector("[data-slot=price-cell]")!;
    expect(within(price as HTMLElement).getByText(/^Prix : 2\s500\sF$/)).toHaveClass("sr-only");
    expect(price.querySelector("[aria-hidden=true]")).toHaveTextContent(/2\s500\sF/);
    expect(within(row!.querySelector("[data-slot=stock-cell]") as HTMLElement).getByText("1 exemplaire en stock")).toHaveClass("sr-only");
  });

  it("the reserved column: « n · paiement en cours », else « — », hidden under 1100 px like the price, where the note says it (story 05-02)", () => {
    const held = listing("ONLINE", { quantity: 1, reservedQuantity: 1 });
    renderWithIntl(<MyBooks items={[held, ALL[1]!]} filter="tout" />);
    const [heldRow, freeRow] = within(screen.getByRole("list", { name: "Mes livres" })).getAllByRole("listitem");
    const cell = heldRow!.querySelector<HTMLElement>("[data-slot=reserved-cell]")!;
    expect(cell.querySelector("[aria-hidden=true]")).toHaveTextContent("1 · paiement en cours");
    expect(within(cell).getByText("Réservé : 1 exemplaire, paiement en cours")).toHaveClass("sr-only");
    expect(cell).toHaveClass("hidden", "min-[1101px]:block");
    const free = freeRow!.querySelector<HTMLElement>("[data-slot=reserved-cell]")!;
    expect(free.querySelector("[aria-hidden=true]")).toHaveTextContent("—");
    expect(within(free).getByText("Réservé : aucun")).toHaveClass("sr-only");
    // Under 1100 px, where the column is hidden, the held count joins the row's note (as the price does).
    expect(heldRow!.querySelector("[data-slot=reserved-note]")).toHaveTextContent("· 1 réservé, paiement en cours");
    expect(heldRow!.querySelector("[data-slot=reserved-note]")).toHaveClass("min-[1101px]:hidden");
    expect(freeRow!.querySelector("[data-slot=reserved-note]")).toBeNull();
    // The head names the column, at the same breakpoint.
    expect(screen.getByText("Réservé", { selector: "span" })).toHaveClass("hidden", "min-[1101px]:block");
  });

  describe("drafts in « Mes livres » (story 15-06)", () => {
    const draft = (over: Partial<DraftSummary> = {}): DraftSummary => ({
      id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      listingId: null,
      title: null,
      photoUrl: null,
      missing: ["TITLE", "PRICE"],
      updatedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
      ...over,
    });

    it("criterion 6: « À compléter » lists each new copy's draft, « Sans titre », what it misses, « Reprendre »; counted in « Brouillons »", () => {
      api();
      const typed = draft({ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", title: "Ville cruelle", missing: [], photoUrl: "https://res.cloudinary.com/x/image/upload/v1/a.jpg" });
      renderWithIntl(<MyBooks items={ALL} filter="tout" drafts={[draft(), typed]} />);
      const panel = screen.getByRole("list", { name: "Brouillons à compléter" });
      const rows = within(panel).getAllByRole("listitem");
      expect(rows[0]).toHaveTextContent("Sans titre");
      expect(rows[0]).toHaveTextContent("Manque : titre, prix");
      expect(rows[0]).toHaveTextContent(/Enregistré il y a 5 minutes/);
      expect(within(rows[0]!).getByRole("link", { name: "Reprendre « Sans titre »" })).toHaveAttribute("href", "/seller/studio/dddddddd-dddd-4ddd-8ddd-dddddddddddd");
      expect(rows[1]).toHaveTextContent("Prêt à publier");
      expect(screen.getByRole("heading", { level: 2, name: /À compléter/ })).toHaveTextContent("2");
      const brouillons = chipsOf(ALL, "tout", null, 2).find((chip) => chip.filter === "brouillons");
      expect(brouillons?.count).toBe(chipsOf(ALL, "tout").find((chip) => chip.filter === "brouillons")!.count + 2);
    });

    it("no draft: no panel; only drafts: the panel instead of the empty page", () => {
      api();
      const none = renderWithIntl(<MyBooks items={ALL} filter="tout" drafts={[]} />);
      expect(screen.queryByRole("list", { name: "Brouillons à compléter" })).toBeNull();
      none.unmount();
      renderWithIntl(<MyBooks items={[]} filter="tout" drafts={[draft()]} />);
      expect(screen.getByRole("list", { name: "Brouillons à compléter" })).toBeInTheDocument();
    });

    it("criterion 7: a published copy with unpublished changes says so on its row, with « Reprendre »; it stays out of « À compléter »", () => {
      api();
      const online = ALL[1]!;
      renderWithIntl(<MyBooks items={ALL} filter="tout" drafts={[draft({ listingId: online.id, title: online.book.title })]} />);
      expect(screen.queryByRole("list", { name: "Brouillons à compléter" })).toBeNull();
      expect(screen.getByText(/Modifications non publiées/)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: `Reprendre « ${online.book.title} »` })).toHaveAttribute("href", "/seller/studio/dddddddd-dddd-4ddd-8ddd-dddddddddddd");
    });
  });

  describe("the main photo (story 15-02)", () => {
    const A = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", url: "https://res.cloudinary.com/x/image/upload/v1/a.jpg" };
    const B = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", url: "https://res.cloudinary.com/x/image/upload/v1/b.jpg" };

    it("the row shows the chosen main photo, else the first", () => {
      const chosen = listing("ONLINE", { photos: [{ ...A, isMain: false, tableOfContents: false }, { ...B, isMain: true, tableOfContents: false }] });
      const first = renderWithIntl(<BookRow listing={chosen} />);
      expect(first.container.querySelector("img")).toHaveAttribute("src", B.url);
      first.unmount();
      const none = renderWithIntl(<BookRow listing={listing("ONLINE", { photos: [{ ...A, isMain: false, tableOfContents: false }, { ...B, isMain: false, tableOfContents: false }] })} />);
      expect(none.container.querySelector("img")).toHaveAttribute("src", A.url);
    });

  });

});

describe("the price hint (story 04-06)", () => {
  it("says the other shops' range for the edition and condition", async () => {
    api(() => Response.json({ range: { minXaf: 2000, maxXaf: 3500 } }));
    renderWithIntl(<PriceHint editionId="e1" condition="GOOD" />);
    expect(await screen.findByText(/Autres « bon état » : 2\s000 – 3\s500 F/)).toBeInTheDocument();
    expect(sent.map((s) => s.url)).toEqual(["/api/v1/seller/editions/e1/price-range?condition=GOOD"]);
  });

  it("says nothing below three shops, or without an edition", async () => {
    api(() => Response.json({ range: null }));
    const { container } = renderWithIntl(<PriceHint editionId="e1" condition="NEW" />);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(container).toBeEmptyDOMElement();
    const none = renderWithIntl(<PriceHint editionId={null} condition="NEW" />);
    expect(none.container).toBeEmptyDOMElement();
    expect(sent).toHaveLength(1);
  });
});
