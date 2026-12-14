import type { MyListing } from "@binah/openapi-client";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MyBooks } from "@/components/seller/my-books";
import { StockCorrectionProvider } from "@/components/seller/stock-correction";
import { activeSellerTab, PERMANENT_REDIRECTS, routes } from "@/lib/navigation";
import { checkCorrection, reasonsFor, saveCorrection, stepTarget } from "@/lib/seller-stock";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }), usePathname: () => "/seller/books" }));
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (...args: unknown[]) => toastSuccess(...args), error: (...args: unknown[]) => toastError(...args) } }));

let n = 0;
function listing(title: string, quantity: number, extra: Partial<MyListing> = {}): MyListing {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    status: "PUBLISHED",
    state: quantity === 0 ? "SOLD_OUT" : "ONLINE",
    condition: "NEW",
    priceXaf: 5500,
    quantity,
    reservedQuantity: 0,
    // No alert (threshold 0): the stock tools alone; « Stock bas » is stock-alerts.test.tsx.
    lowStockThreshold: 0,
    stockState: quantity === 0 ? "SOLD_OUT" : "IN_STOCK",
    description: null,
    otherTitle: null,
    sellerRef: null,
    publishedAt: "2026-12-02T10:00:00.000Z",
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

/** The viewport: wide (≥ 901 px, the side panel) or not (the overlay; a Drawer at ≤ 700 px). */
function viewport(width: number) {
  window.matchMedia = (query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query);
    return { matches: min ? width >= Number(min[1]) : false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } as unknown as MediaQueryList;
  };
}

let sent: Array<{ url: string; body: Record<string, unknown> }> = [];
function api(answer: (body: Record<string, unknown>) => Response) {
  sent = [];
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as Record<string, unknown>;
    sent.push({ url: input as string, body });
    return answer(body);
  });
}

const page = (items: MyListing[]) =>
  renderWithIntl(
    <StockCorrectionProvider>
      <MyBooks items={items} filter="tout" />
    </StockCorrectionProvider>,
  );

const rowOf = (title: string) => screen.getAllByRole("listitem").find((row) => row.textContent?.includes(title))!;
/** The reasons offered: the chips of « Pourquoi ? (obligatoire) » (a single-choice toggle group, radios). */
const reasonOptions = (panel: HTMLElement) => within(panel).queryAllByRole("radio").map((option) => option.textContent);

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

describe("« Corriger un stock » on « Mes livres » (story 05-01)", () => {
  it("the minus shows only the minus reasons", async () => {
    viewport(1440);
    const user = userEvent.setup();
    page([listing("Petit Pays", 1), listing("Munyal", 5)]);
    const panel = document.querySelector<HTMLElement>("[data-slot=stock-correction-panel]")!;
    expect(panel).toHaveTextContent("Corriger un stock");
    expect(panel).toHaveTextContent("Touchez − ou + sur un livre pour corriger son stock.");

    await user.click(within(rowOf("Petit Pays")).getByRole("button", { name: "Retirer un exemplaire de « Petit Pays »" }));
    // The side panel (no overlay on a wide screen): « Petit Pays » : 1 → 0, the « − » reasons only.
    expect(within(panel).getByText((_, el) => el?.getAttribute("data-slot") === "stock-change")).toHaveTextContent("« Petit Pays » : 1 → 0");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(reasonOptions(panel)).toEqual(["Vendu en boutique", "Abîmé, retiré de la vente", "Perdu", "Erreur de comptage"]);
    expect(within(panel).getByRole("radiogroup", { name: "Pourquoi ? (obligatoire)" })).toBeInTheDocument();
    expect(within(panel).getByRole("textbox", { name: "Note" }).tagName).toBe("TEXTAREA");
    // The row shows the staged target; at 0, « − » can go no lower.
    expect(within(rowOf("Petit Pays")).getByRole("button", { name: /Retirer un exemplaire/ })).toBeDisabled();
    // No reason: « Enregistrer le mouvement » is not possible.
    expect(within(panel).getByRole("button", { name: "Enregistrer le mouvement" })).toBeDisabled();

    // « + » on another book: its own change, the « + » reasons.
    await user.click(within(rowOf("Munyal")).getByRole("button", { name: "Ajouter un exemplaire à « Munyal »" }));
    expect(panel).toHaveTextContent("« Munyal » : 5 → 6");
    expect(reasonOptions(panel)).toEqual(["Erreur de comptage", "Réassort reçu"]);
  });

  it("several taps stage one change, saved as one movement with the quantity seen", async () => {
    viewport(1440);
    const user = userEvent.setup();
    const munyal = listing("Munyal", 3);
    api((body) => Response.json({ listingId: munyal.id, quantity: 6, movement: { id: "m", type: "RESTOCK", reason: body.reason, delta: 3, quantityAfter: 6, note: body.note ?? null, createdAt: "2026-12-06T09:15:00.000Z" } }, { status: 201 }));
    page([munyal]);
    const more = within(rowOf("Munyal")).getByRole("button", { name: "Ajouter un exemplaire à « Munyal »" });
    for (let i = 0; i < 3; i++) await user.click(more);
    const panel = document.querySelector<HTMLElement>("[data-slot=stock-correction-panel]")!;
    expect(panel).toHaveTextContent("« Munyal » : 3 → 6");
    await user.click(within(panel).getByRole("radio", { name: "Réassort reçu" }));
    await user.type(within(panel).getByLabelText("Note"), "  Carton  du matin ");
    await user.click(within(panel).getByRole("button", { name: "Enregistrer le mouvement" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("« Munyal » : 6 exemplaires en stock."));
    expect(sent).toEqual([{ url: `/api/v1/seller/listings/${munyal.id}/stock-movements`, body: { delta: 3, reason: "RESTOCK_RECEIVED", expectedQuantity: 3, note: "Carton du matin" } }]);
    // The row shows the new quantity, the panel waits for the next tap, the page is read again.
    expect(rowOf("Munyal").querySelector("[data-slot=stock-value]")).toHaveTextContent("6");
    expect(panel).toHaveTextContent("Touchez − ou + sur un livre");
    expect(refresh).toHaveBeenCalled();
  });

  it("a stock changed meanwhile says so and reads the row again", async () => {
    viewport(1440);
    const user = userEvent.setup();
    api(() => Response.json({ error: { code: "STOCK_CHANGED", message: "Le stock de ce livre vient de changer.", requestId: "r" } }, { status: 409 }));
    page([listing("Petit Pays", 1)]);
    await user.click(within(rowOf("Petit Pays")).getByRole("button", { name: /Retirer un exemplaire/ }));
    const panel = document.querySelector<HTMLElement>("[data-slot=stock-correction-panel]")!;
    await user.click(within(panel).getByRole("radio", { name: "Vendu en boutique" }));
    await user.click(within(panel).getByRole("button", { name: "Enregistrer le mouvement" }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Le stock de ce livre vient de changer."));
    expect(refresh).toHaveBeenCalled();
    expect(rowOf("Petit Pays").querySelector("[data-slot=stock-value]")).toHaveTextContent("1");
    expect(panel).toHaveTextContent("Touchez − ou + sur un livre");
  });

  it("a correction below the copies a checkout holds says how many, and reads the row again (story 05-02)", async () => {
    viewport(1440);
    const user = userEvent.setup();
    api(() =>
      Response.json(
        { error: { code: "STOCK_RESERVED", message: "1 exemplaire réservé par un paiement en cours.", details: { reservedQuantity: 1 }, requestId: "r" } },
        { status: 409 },
      ),
    );
    page([listing("Petit Pays", 2, { reservedQuantity: 1 })]);
    await user.click(within(rowOf("Petit Pays")).getByRole("button", { name: /Retirer un exemplaire/ }));
    await user.click(within(rowOf("Petit Pays")).getByRole("button", { name: /Retirer un exemplaire/ }));
    const panel = document.querySelector<HTMLElement>("[data-slot=stock-correction-panel]")!;
    await user.click(within(panel).getByRole("radio", { name: "Vendu en boutique" }));
    await user.click(within(panel).getByRole("button", { name: "Enregistrer le mouvement" }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("1 exemplaire réservé par un paiement en cours."));
    expect(sent).toEqual([{ url: expect.stringContaining("/stock-movements"), body: { delta: -2, reason: "SOLD_IN_SHOP", expectedQuantity: 2 } }]);
    expect(refresh).toHaveBeenCalled();
    expect(rowOf("Petit Pays").querySelector("[data-slot=stock-value]")).toHaveTextContent("2");
    expect(panel).toHaveTextContent("Touchez − ou + sur un livre");
  });

  it("on a phone the panel is a drawer, with the − reasons and − / + of its own", async () => {
    viewport(390);
    const user = userEvent.setup();
    page([listing("Petit Pays", 2)]);
    // The side column is hidden below the wide layout (CSS), and never holds the staged change there.
    expect(document.querySelector("[data-slot=stock-panel]")).toHaveClass("hidden");
    await user.click(within(rowOf("Petit Pays")).getByRole("button", { name: "Retirer un exemplaire de « Petit Pays »" }));
    const drawer = await screen.findByRole("dialog", { name: "Corriger un stock" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "drawer");
    expect(drawer).toHaveTextContent("« Petit Pays » : 2 → 1");
    expect(reasonOptions(drawer)).toEqual(["Vendu en boutique", "Abîmé, retiré de la vente", "Perdu", "Erreur de comptage"]);
    expect(within(drawer).getByRole("button", { name: "Enregistrer le mouvement" })).toBeDisabled();
    expect(document.querySelector("[data-slot=stock-correction-panel]")).not.toHaveTextContent("Petit Pays");
    // Two more « + » turn it into a « + » change: the reasons follow the sign.
    await user.click(within(drawer).getByRole("button", { name: "Ajouter un exemplaire" }));
    expect(drawer).toHaveTextContent("« Petit Pays » : 2 → 2");
    expect(reasonOptions(drawer)).toEqual([]);
    await user.click(within(drawer).getByRole("button", { name: "Ajouter un exemplaire" }));
    expect(drawer).toHaveTextContent("« Petit Pays » : 2 → 3");
    expect(reasonOptions(drawer)).toEqual(["Erreur de comptage", "Réassort reçu"]);
  });

  it("between 701 and 900 px it is the same overlay, as a centred dialog", async () => {
    viewport(800);
    const user = userEvent.setup();
    page([listing("Petit Pays", 1)]);
    await user.click(within(rowOf("Petit Pays")).getByRole("button", { name: /Retirer un exemplaire/ }));
    expect(await screen.findByRole("dialog", { name: "Corriger un stock" })).toHaveAttribute("data-overlay-mode", "dialog");
  });

  it("a saved quantity gives way to the page's own once the page reads the copy again (review P3-2)", async () => {
    viewport(1440);
    const user = userEvent.setup();
    const munyal = listing("Munyal", 3);
    api(() => Response.json({ listingId: munyal.id, quantity: 4, movement: { id: "m", type: "RESTOCK", reason: "RESTOCK_RECEIVED", delta: 1, quantityAfter: 4, note: null, createdAt: "2026-12-06T09:15:00.000Z" } }, { status: 201 }));
    const pageOf = (quantity: number) => (
      <NextIntlClientProvider locale="fr" messages={messages}>
        <StockCorrectionProvider>
          <MyBooks items={[{ ...munyal, quantity }]} filter="tout" />
        </StockCorrectionProvider>
      </NextIntlClientProvider>
    );
    const { rerender } = render(pageOf(3));
    const value = () => rowOf("Munyal").querySelector("[data-slot=stock-value]");
    await user.click(within(rowOf("Munyal")).getByRole("button", { name: "Ajouter un exemplaire à « Munyal »" }));
    const panel = document.querySelector<HTMLElement>("[data-slot=stock-correction-panel]")!;
    await user.click(within(panel).getByRole("radio", { name: "Réassort reçu" }));
    await user.click(within(panel).getByRole("button", { name: "Enregistrer le mouvement" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    // Before the page is read again: the saved 4 over the page's 3.
    expect(value()).toHaveTextContent("4");
    // Read again: the page's 4.
    rerender(pageOf(4));
    expect(value()).toHaveTextContent("4");
    // Changed elsewhere later (another device, a sale): the page's quantity, never the old save.
    rerender(pageOf(2));
    expect(value()).toHaveTextContent("2");
    rerender(pageOf(3));
    expect(value()).toHaveTextContent("3");
  });

  it("the first tap moves the focus to the side panel; the change is read out by a region already there (review P3-3)", async () => {
    viewport(1440);
    const user = userEvent.setup();
    page([listing("Petit Pays", 2)]);
    const panel = document.querySelector<HTMLElement>("[data-slot=stock-correction-panel]")!;
    const live = panel.querySelector<HTMLElement>("[data-slot=stock-change]")!;
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live).toHaveTextContent("Touchez − ou + sur un livre pour corriger son stock.");

    within(rowOf("Petit Pays")).getByRole("button", { name: "Retirer un exemplaire de « Petit Pays »" }).focus();
    await user.keyboard("{Enter}");
    // The same region, updated (not mounted with its words): a screen reader reads it.
    expect(panel.querySelector("[data-slot=stock-change]")).toBe(live);
    expect(live).toHaveTextContent("« Petit Pays » : 2 → 1");
    expect(document.activeElement).toBe(within(panel).getByRole("heading", { name: "Corriger un stock" }));
    // The keyboard goes on in the panel: its own − / +, then the reasons.
    await user.tab();
    expect(document.activeElement).toBe(within(panel).getByRole("button", { name: "Retirer un exemplaire" }));
    await user.keyboard("{Enter}");
    expect(live).toHaveTextContent("« Petit Pays » : 2 → 0");
    expect(panel.querySelector("[data-slot=stock-change]")).toBe(live);
  });

  it("a copy at 0 cannot go lower", () => {
    viewport(1440);
    page([listing("Le Ventre de l’Atlantique", 0)]);
    expect(within(rowOf("Le Ventre")).getByRole("button", { name: /Retirer un exemplaire/ })).toBeDisabled();
    expect(within(rowOf("Le Ventre")).getByRole("button", { name: /Ajouter un exemplaire/ })).toBeEnabled();
  });
});

describe("the rules the panel checks before the API", () => {
  it("stages within 0–999 and offers the reasons of the sign", () => {
    expect(stepTarget(0, -1)).toBe(0);
    expect(stepTarget(999, 1)).toBe(999);
    expect(stepTarget(3, 1)).toBe(4);
    expect(reasonsFor({ from: 1, to: 0 })).toEqual(["SOLD_IN_SHOP", "DAMAGED", "LOST", "COUNT_ERROR"]);
    expect(reasonsFor({ from: 1, to: 5 })).toEqual(["COUNT_ERROR", "RESTOCK_RECEIVED"]);
    expect(reasonsFor({ from: 2, to: 2 })).toEqual([]);
  });

  it("refuses without a reason, with one of the other sign, or a long note, and sends nothing", async () => {
    const staged = { listingId: "00000000-0000-4000-8000-000000000001", title: "Petit Pays", from: 1, to: 0 };
    expect(checkCorrection(staged, null, "")).toEqual({ reason: true });
    expect(checkCorrection(staged, "RESTOCK_RECEIVED", "")).toEqual({ reason: true });
    expect(checkCorrection(staged, "SOLD_IN_SHOP", "📚".repeat(201))).toEqual({ note: true });
    expect(checkCorrection(staged, "SOLD_IN_SHOP", "zéro​largeur")).toEqual({ note: true });
    expect(checkCorrection(staged, "SOLD_IN_SHOP", ` ${"📚".repeat(200)} `)).toEqual({});
    const send = vi.fn();
    expect(await saveCorrection(staged, null, "", send)).toEqual({ ok: false, errors: { reason: true } });
    expect(send).not.toHaveBeenCalled();
  });
});

describe("/seller/stock (story 05-01)", () => {
  it("seller stock redirects to my books", async () => {
    expect(PERMANENT_REDIRECTS).toContainEqual({ source: "/seller/stock", destination: "/seller/books", permanent: true });
    expect(PERMANENT_REDIRECTS).toContainEqual({ source: "/:locale(fr|en)/seller/stock", destination: "/:locale/seller/books", permanent: true });
    const { default: config } = await import("../next.config");
    const rules = await config.redirects!();
    expect(rules).toEqual(expect.arrayContaining([{ source: routes.sellerStock, destination: routes.sellerBooks, permanent: true }]));
    // The « Livres » tab stays lit on both.
    expect(activeSellerTab("/seller/books")).toBe("stock");
    expect(activeSellerTab("/seller/stock")).toBe("stock");
  });
});
