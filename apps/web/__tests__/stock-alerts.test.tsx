import type { MyListing } from "@binah/openapi-client";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MyBooks } from "@/components/seller/my-books";
import { StockCorrectionProvider } from "@/components/seller/stock-correction";
import { StockTodayLine, StockTodayLoading } from "@/components/seller/stock-today";
import { chipsOf, keeps, readFilter } from "@/lib/my-books";
import { readThreshold, saveThreshold } from "@/lib/seller-stock";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }), usePathname: () => "/seller/books" }));
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (...args: unknown[]) => toastSuccess(...args), error: (...args: unknown[]) => toastError(...args) } }));

let n = 0;
/** A copy as the API answers it: its `stockState` is the API's, never recomputed by the page. */
function listing(title: string, quantity: number, stockState: MyListing["stockState"], extra: Partial<MyListing> = {}): MyListing {
  n += 1;
  const status = stockState === "OFF_SALE" ? "DRAFT" : "PUBLISHED";
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    status,
    state: status === "DRAFT" ? "DRAFT" : quantity === 0 ? "SOLD_OUT" : "ONLINE",
    condition: "NEW",
    priceXaf: 5500,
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
    ...extra,
  };
}

/** The criterion's shop: copies at 1, 3 and 0, a draft at 1, a copy at 2 with 2 held. */
const SHOP = [
  listing("Petit Pays", 1, "LOW"),
  listing("Munyal", 3, "IN_STOCK"),
  listing("Le Ventre de l'Atlantique", 0, "SOLD_OUT"),
  listing("Une vie de boy", 1, "OFF_SALE"),
  listing("Contes et légendes du Cameroun", 2, "LOW", { reservedQuantity: 2 }),
];
/** The eyebrow's totals (story 05-05, stock-shelf.test.tsx) are not this file's subject. */
const TOTALS = { copies: 6, titles: 4, valueXaf: 33_000 };
const SUMMARY = { low: 2, soldOut: 1, reserved: 1, ...TOTALS };

function viewport(width: number) {
  window.matchMedia = (query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query);
    return { matches: min ? width >= Number(min[1]) : false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } as unknown as MediaQueryList;
  };
}

const rows = () => within(screen.getByRole("list", { name: "Mes livres" })).getAllByRole("listitem");
const noteOf = (row: HTMLElement) => row.querySelector<HTMLElement>("[data-slot=book-note]")!;

const originalMatchMedia = window.matchMedia;
beforeEach(() => {
  refresh.mockReset();
  toastSuccess.mockReset();
  toastError.mockReset();
});
afterEach(() => {
  window.matchMedia = originalMatchMedia;
  vi.restoreAllMocks();
});

describe("« Stock bas », « Épuisés », « Réservés » on « Mes livres » (story 05-04)", () => {
  it("chips filter and match the summary", () => {
    renderWithIntl(<MyBooks items={SHOP} filter="stock-bas" summary={SUMMARY} />);
    const chips = within(screen.getByRole("navigation", { name: "Filtrer mes livres" })).getAllByRole("link");
    // The board's order, with the summary's counts.
    expect(chips.map((chip) => chip.textContent)).toEqual(["Tout · 5", "Stock bas · 2", "Épuisés · 1", "Réservés · 1", "Occasion · 0", "Brouillons · 1"]);
    expect(chips[1]).toHaveAttribute("href", "/seller/books?filtre=stock-bas");
    expect(chips[1]).toHaveAttribute("aria-current", "page");
    expect(chips[2]).toHaveAttribute("href", "/seller/books?filtre=epuises");
    expect(chips[3]).toHaveAttribute("href", "/seller/books?filtre=reserves");
    // Only the low books, each noted « Stock bas » in the board's blue.
    expect(rows()).toHaveLength(2);
    expect(rows().map((row) => row.textContent)).toEqual([expect.stringContaining("Petit Pays"), expect.stringContaining("Contes et légendes du Cameroun")]);
    for (const row of rows()) {
      expect(noteOf(row).firstChild!.textContent).toBe("Stock bas");
      expect(noteOf(row)).toHaveClass("text-accent-strong");
    }
    // The 390 px row note keeps « 2 réservés, paiement en cours » (story 05-02).
    expect(noteOf(rows()[1]!)).toHaveTextContent("2 réservés, paiement en cours");
  });

  it("« Épuisés » and « Réservés » keep their books; the note reads « Épuisé »", () => {
    const { unmount } = renderWithIntl(<MyBooks items={SHOP} filter="epuises" summary={SUMMARY} />);
    expect(rows()).toHaveLength(1);
    expect(noteOf(rows()[0]!).firstChild!.textContent).toBe("Épuisé");
    expect(noteOf(rows()[0]!)).toHaveClass("text-accent-strong");
    unmount();
    renderWithIntl(<MyBooks items={SHOP} filter="reserves" summary={SUMMARY} />);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent("Contes et légendes du Cameroun");
  });

  it("without the summary the chips count the rows' own states; the URL names the filter", () => {
    expect(chipsOf(SHOP, "tout", null).slice(0, 4).map(({ filter, count }) => [filter, count])).toEqual([
      ["tout", 5],
      ["stock-bas", 2],
      ["epuises", 1],
      ["reserves", 1],
    ]);
    // The rows' state decides, never their figures: a copy at 1 the API says is in stock stays out.
    expect(keeps("stock-bas", listing("Americanah", 1, "IN_STOCK"))).toBe(false);
    expect(keeps("epuises", listing("Americanah", 0, "OFF_SALE", { state: "WITHDRAWN", status: "WITHDRAWN" }))).toBe(false);
    for (const key of ["stock-bas", "epuises", "reserves"] as const) expect(readFilter(key)).toBe(key);
    renderWithIntl(<MyBooks items={SHOP} filter="tout" />);
    const notes = rows().map((row) => noteOf(row).firstChild!.textContent);
    expect(notes).toEqual(["Stock bas", "En ligne", "Épuisé", "Brouillon", "Stock bas"]);
    expect(noteOf(rows()[1]!)).toHaveClass("text-muted");
  });
});

describe("« Alerte stock bas à » in « Corriger un stock » (story 05-04)", () => {
  it("saved on its own: no movement, the page reads the book again", async () => {
    viewport(1440);
    const user = userEvent.setup();
    const munyal = listing("Munyal", 3, "IN_STOCK");
    const sent: Array<{ url: string; method?: string; body: unknown }> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      sent.push({ url: input as string, method: init?.method, body: JSON.parse(init!.body as string) });
      return Response.json({ listingId: munyal.id, lowStockThreshold: 3, stockState: "LOW" });
    });
    renderWithIntl(
      <StockCorrectionProvider>
        <MyBooks items={[munyal]} filter="tout" />
      </StockCorrectionProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Ajouter un exemplaire à « Munyal »" }));
    const panel = document.querySelector<HTMLElement>("[data-slot=stock-correction-panel]")!;
    const field = within(panel).getByRole("textbox", { name: "Alerte stock bas à" });
    expect(field).toHaveValue("1");
    expect(field).toHaveAccessibleDescription("0 : jamais d'alerte");
    const save = within(panel).getByRole("button", { name: "Enregistrer l'alerte" });
    expect(save).toBeDisabled();

    // Out of bounds: said under the field, nothing sent.
    await user.clear(field);
    await user.type(field, "-1");
    await user.click(save);
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(panel).toHaveTextContent("Un nombre entier de 0 à 99.");
    // Read out where it replaces the help (review P3-2).
    expect(document.getElementById(field.getAttribute("aria-describedby")!)).toHaveAttribute("aria-live", "polite");
    expect(sent).toEqual([]);

    await user.clear(field);
    await user.type(field, "3");
    await user.click(save);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(sent).toEqual([{ url: `/api/v1/seller/listings/${munyal.id}/stock-threshold`, method: "PUT", body: { threshold: 3 } }]);
    // The staged 3 → 4 is still unsaved: the toast says so (review P3-1).
    expect(toastSuccess).toHaveBeenCalledWith("« Munyal » : alerte à 3 en stock. Le changement de stock n'est pas enregistré.");
    // The staged stock change is still there, unsaved: the threshold moved no stock.
    expect(panel).toHaveTextContent("« Munyal » : 3 → 4");
    expect(within(panel).getByRole("button", { name: "Enregistrer le mouvement" })).toBeDisabled();
  });

  it("the overlay below the wide layout holds the field too", async () => {
    viewport(390);
    const user = userEvent.setup();
    renderWithIntl(
      <StockCorrectionProvider>
        <MyBooks items={[listing("Petit Pays", 1, "LOW", { lowStockThreshold: 2 })]} filter="tout" />
      </StockCorrectionProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Retirer un exemplaire de « Petit Pays »" }));
    const overlay = await screen.findByRole("dialog", { name: "Corriger un stock" });
    expect(within(overlay).getByRole("textbox", { name: "Alerte stock bas à" })).toHaveValue("2");
  });

  it("reads 0–99 whole, and the API's refusals", async () => {
    expect(["0", "7", " 99 ", "05"].map(readThreshold)).toEqual([0, 7, 99, 5]);
    expect(["", "-1", "100", "2.5", "a", "1e1"].map(readThreshold)).toEqual([null, null, null, null, null, null]);
    const answer = (status: number) => (async () => new Response(null, { status })) as unknown as typeof fetch;
    expect(await saveThreshold("x", "3", answer(404))).toEqual({ ok: false, form: "gone" });
    expect(await saveThreshold("x", "3", answer(403))).toEqual({ ok: false, form: "notApproved" });
    expect(await saveThreshold("x", "3", answer(400))).toEqual({ ok: false, form: "invalid" });
    expect(await saveThreshold("x", "3", answer(500))).toEqual({ ok: false, form: "failed" });
    const offline = (async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;
    expect(await saveThreshold("x", "3", offline)).toEqual({ ok: false, form: "failed" });
  });
});

describe("« Aujourd'hui » on the storefront (story 05-04)", () => {
  it("the today line and its plural", () => {
    const { unmount } = renderWithIntl(<StockTodayLine summary={{ low: 2, soldOut: 0, reserved: 0, ...TOTALS }} />);
    const line = document.querySelector("[data-slot=stock-today]")!;
    expect(line).toHaveTextContent("Aujourd'hui, 2 livres sont presque épuisés.");
    // Named with its context, its visible words included (review P3-5).
    expect(within(line as HTMLElement).getByRole("link", { name: "Voir 2 livres presque épuisés" })).toHaveAttribute("href", "/seller/books?filtre=stock-bas");
    unmount();

    const one = renderWithIntl(<StockTodayLine summary={{ low: 1, soldOut: 3, reserved: 1, ...TOTALS }} />);
    expect(document.querySelector("[data-slot=stock-today]")).toHaveTextContent("Aujourd'hui, 1 livre est presque épuisé.");
    one.unmount();

    // None low: no line at all.
    const none = renderWithIntl(<StockTodayLine summary={{ low: 0, soldOut: 2, reserved: 1, ...TOTALS }} />);
    expect(document.querySelector("[data-slot=stock-today]")).toBeNull();
    none.unmount();

    // The counts failed: a quiet line that still leads to « Mes livres ».
    const failed = renderWithIntl(<StockTodayLine summary={null} />);
    expect(document.querySelector("[data-slot=stock-today]")).toHaveTextContent("Le point sur votre stock n'a pas pu être chargé.");
    expect(screen.getByRole("link", { name: "Voir mes livres" })).toHaveAttribute("href", "/seller/books");
    failed.unmount();

    renderWithIntl(<StockTodayLoading />);
    expect(screen.getByRole("status")).toHaveTextContent("Chargement du point sur votre stock…");
  });
});
