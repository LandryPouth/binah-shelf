import type { MyListing, StockHistoryLine, StockHistoryPage } from "@binah/openapi-client";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MyBooks } from "@/components/seller/my-books";
import { StockCorrectionProvider } from "@/components/seller/stock-correction";
import { StockHistoryProvider } from "@/components/seller/stock-history";
import { appendPage, signed, whenOf } from "@/lib/stock-history";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }), usePathname: () => "/seller/books" }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

let n = 0;
function listing(title: string, quantity: number): MyListing {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    status: "PUBLISHED",
    state: quantity === 0 ? "SOLD_OUT" : "ONLINE",
    condition: "NEW",
    priceXaf: 5500,
    quantity,
    reservedQuantity: 0,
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
  };
}

let m = 0;
function line(listingId: string, extra: Partial<StockHistoryLine>): StockHistoryLine {
  m += 1;
  return {
    id: `33333333-3333-4333-8333-${String(m).padStart(12, "0")}`,
    createdAt: new Date().toISOString(),
    listingId,
    type: "RESTOCK",
    reason: "RESTOCK_RECEIVED",
    note: null,
    delta: 1,
    heldDelta: 0,
    quantityAfter: 1,
    author: { deleted: false, name: "Awa" },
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

type Answer = (url: string, method: string) => Response;
let calls: Array<{ url: string; method: string }> = [];
function api(answer: Answer) {
  calls = [];
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input as string;
    const method = init?.method ?? "GET";
    calls.push({ url, method });
    return answer(url, method);
  });
}
const pageOf = (items: StockHistoryLine[], next: string | null = null): StockHistoryPage => ({ items, next });

const page = (items: MyListing[]) =>
  renderWithIntl(
    <StockCorrectionProvider>
      <StockHistoryProvider listings={items}>
        <MyBooks items={items} filter="tout" />
      </StockHistoryProvider>
    </StockCorrectionProvider>,
  );

const rowOf = (title: string) => within(screen.getByRole("list", { name: "Mes livres" })).getAllByRole("listitem").find((row) => row.textContent?.includes(title))!;
const linesOf = (container: HTMLElement) => [...container.querySelectorAll("[data-slot=movement]")].map((li) => li.textContent);

const originalMatchMedia = window.matchMedia;
beforeEach(() => refresh.mockReset());
afterEach(() => {
  window.matchMedia = originalMatchMedia;
  vi.restoreAllMocks();
});

describe("the time of a line (Africa/Douala)", () => {
  const now = new Date("2026-12-07T09:30:00.000Z"); // 10:30 in Douala
  it("« 10:42 » today, « hier », then « 3 déc. »; the day is Douala's", () => {
    expect(whenOf("2026-12-07T09:42:00.000Z", now)).toEqual({ kind: "today", text: "10:42" });
    // 23:30 UTC on the 6th is 00:30 on the 7th in Douala: today.
    expect(whenOf("2026-12-06T23:30:00.000Z", now)).toEqual({ kind: "today", text: "00:30" });
    expect(whenOf("2026-12-06T22:59:00.000Z", now)).toEqual({ kind: "yesterday" });
    expect(whenOf("2026-12-03T10:00:00.000Z", now)).toEqual({ kind: "date", text: "3 déc. 2026, 11:00" });
    expect(whenOf("2025-12-03T10:00:00.000Z", now)).toEqual({ kind: "date", text: "3 déc. 2025, 11:00" });
  });

  it("on /en, a line at 23:30 UTC on 11/12 reads « 12 Dec 2026, 00:30 » (Douala), « 12 déc. 2026, 00:30 » on /fr (story 12-03)", () => {
    const later = new Date("2026-12-20T10:00:00.000Z");
    expect(whenOf("2026-12-11T23:30:00.000Z", later, "en")).toEqual({ kind: "date", text: "12 Dec 2026, 00:30" });
    expect(whenOf("2026-12-11T23:30:00.000Z", later, "fr")).toEqual({ kind: "date", text: "12 déc. 2026, 00:30" });
    expect(whenOf("2026-12-19T23:30:00.000Z", later, "en")).toEqual({ kind: "today", text: "00:30" });
  });

  it("a signed change with a true minus; none for 0; a page never repeats a line", () => {
    expect([signed(4), signed(-1), signed(0)]).toEqual(["+4", "−1", null]);
    const [a, b, c] = [line("x", {}), line("x", {}), line("x", {})];
    expect(appendPage([a!, b!], [b!, c!]).map((l) => l.id)).toEqual([a!.id, b!.id, c!.id]);
  });
});

describe("« Derniers mouvements » (story 05-03)", () => {
  it("reason, note, author and hold lines", async () => {
    viewport(1440);
    const ventre = listing("Le Ventre de l'Atlantique", 0);
    const munyal = listing("Munyal", 5);
    const petit = listing("Petit Pays", 1);
    const lines = [
      line(ventre.id, { type: "DAMAGE", reason: "DAMAGED", note: "couverture déchirée", delta: -1, quantityAfter: 0 }),
      line(munyal.id, { delta: 4, quantityAfter: 5, author: { deleted: false, name: "Brice" } }),
      // Holds (story 05-02): a line that moves only what is held says so in words, the on-hand quantity unchanged.
      line(petit.id, { type: "RESERVATION", reason: null, delta: 0, heldDelta: 1, quantityAfter: 1, author: null }),
      line(petit.id, { type: "MANUAL_ADJUSTMENT", reason: "SOLD_IN_SHOP", delta: -1, quantityAfter: 1, author: { deleted: true } }),
      line(petit.id, { type: "OPENING_BALANCE", reason: null, delta: 2, quantityAfter: 2, author: null }),
      line(petit.id, { createdAt: "2026-01-03T10:00:00.000Z" }),
    ];
    api(() => Response.json(pageOf(lines)));
    page([ventre, munyal, petit]);
    const latest = document.querySelector<HTMLElement>("[data-slot=latest-movements]")!;
    expect(within(latest).getByRole("heading", { name: "Derniers mouvements" })).toBeInTheDocument();
    await waitFor(() => expect(linesOf(latest)).toHaveLength(5));
    const time = new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Douala", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(lines[0]!.createdAt));
    const [damaged, restock, hold, sold, opening] = [...latest.querySelectorAll<HTMLElement>("[data-slot=movement]")];
    expect(damaged!.querySelector("time")).toHaveTextContent(time);
    expect(damaged!.querySelector("[data-slot=movement-change]")).toHaveTextContent("Le Ventre de l'Atlantique −1");
    expect(damaged!.querySelector("[data-slot=movement-cause]")).toHaveTextContent("Abîmé : couverture déchirée · Awa");
    expect(damaged!.querySelector("[data-slot=movement-after]")).toHaveTextContent("0");
    expect(restock).toHaveTextContent("Munyal +4");
    expect(restock).toHaveTextContent("Réassort reçu · Brice");
    expect(restock!.querySelector("[data-slot=movement-after]")).toHaveTextContent("5");
    expect(hold!.querySelector("[data-slot=movement-change]")!.textContent).toBe("Petit Pays réservé");
    expect(hold!.querySelector("[data-slot=movement-cause]")).toHaveTextContent(/^Paiement en cours · libéré après 15 min$/);
    expect(hold!.querySelector("[data-slot=movement-after]")).toHaveTextContent("1");
    // A deleted author reads « compte supprimé ».
    expect(sold!.querySelector("[data-slot=movement-cause]")).toHaveTextContent(/^Vendu en boutique · compte supprimé$/);
    expect(opening!.querySelector("[data-slot=movement-cause]")).toHaveTextContent(/^Solde d’ouverture$/);
    // Five in the panel; « Voir tout » opens every line, the older one with its date.
    expect(latest).not.toHaveTextContent("3 janv.");
    await userEvent.setup().click(within(latest).getByRole("button", { name: "Voir tout" }));
    const dialog = await screen.findByRole("dialog", { name: "Derniers mouvements" });
    expect(dialog).toHaveAttribute("data-overlay-mode", "dialog");
    await waitFor(() => expect(linesOf(dialog)).toHaveLength(6));
    expect(dialog.querySelectorAll("time")[5]).toHaveTextContent("3 janv.");
    expect(calls.every(({ url }) => url === "/api/v1/seller/stock-movements")).toBe(true);
  });

  it("hold lines in words (story 05-02): « réservé » counted from the held change, « libéré », and a sale with its number", async () => {
    viewport(1440);
    const petit = listing("Petit Pays", 1);
    const lines = [
      line(petit.id, { type: "SALE", reason: null, delta: -1, heldDelta: -1, quantityAfter: 1, author: null }),
      line(petit.id, { type: "RESERVATION_RELEASE", reason: null, delta: 0, heldDelta: -2, quantityAfter: 2, author: null }),
      line(petit.id, { type: "RESERVATION_RELEASE", reason: null, delta: 0, heldDelta: -1, quantityAfter: 2, author: null }),
      line(petit.id, { type: "RESERVATION", reason: null, delta: 0, heldDelta: 2, quantityAfter: 2, author: null }),
    ];
    api(() => Response.json(pageOf(lines)));
    page([petit]);
    const latest = document.querySelector<HTMLElement>("[data-slot=latest-movements]")!;
    await waitFor(() => expect(linesOf(latest)).toHaveLength(4));
    const rows = [...latest.querySelectorAll<HTMLElement>("[data-slot=movement]")].map((row) => [
      row.querySelector("[data-slot=movement-change]")!.textContent,
      row.querySelector("[data-slot=movement-cause]")!.textContent,
      row.querySelector("[data-slot=movement-after] [aria-hidden]")!.textContent,
    ]);
    expect(rows).toEqual([
      ["Petit Pays −1", "Vendu en ligne", "1"],
      ["Petit Pays 2 libérés", "Paiement non abouti, remis en vente", "2"],
      ["Petit Pays libéré", "Paiement non abouti, remis en vente", "2"],
      ["Petit Pays 2 réservés", "Paiement en cours · libéré après 15 min", "2"],
    ]);
  });

  it("a saved correction tops the list", async () => {
    viewport(1440);
    const user = userEvent.setup();
    const petit = listing("Petit Pays", 1);
    const older = line(petit.id, { delta: 1, quantityAfter: 1 });
    const sale = line(petit.id, { type: "MANUAL_ADJUSTMENT", reason: "SOLD_IN_SHOP", note: "Vendu au comptoir", delta: -1, quantityAfter: 0 });
    let saved = false;
    api((url, method) => {
      if (method === "POST") {
        saved = true;
        return Response.json({ listingId: petit.id, quantity: 0, movement: { ...sale, author: undefined } }, { status: 201 });
      }
      return Response.json(pageOf(saved ? [sale, older] : [older]));
    });
    page([petit]);
    const latest = document.querySelector<HTMLElement>("[data-slot=latest-movements]")!;
    await waitFor(() => expect(linesOf(latest)).toHaveLength(1));

    await user.click(within(rowOf("Petit Pays")).getByRole("button", { name: "Retirer un exemplaire de « Petit Pays »" }));
    const panel = document.querySelector<HTMLElement>("[data-slot=stock-correction-panel]")!;
    await user.click(within(panel).getByRole("radio", { name: "Vendu en boutique" }));
    await user.type(within(panel).getByLabelText("Note"), "Vendu au comptoir");
    await user.click(within(panel).getByRole("button", { name: "Enregistrer le mouvement" }));

    await waitFor(() => expect(linesOf(latest)).toHaveLength(2));
    expect(latest.querySelector("[data-slot=movement]")).toHaveTextContent("Petit Pays −1");
    expect(latest.querySelector("[data-slot=movement]")).toHaveTextContent("Vendu en boutique : Vendu au comptoir · Awa");
    // The panel is still the page's: the list was read again, the page was not reloaded for it.
    expect(calls.filter(({ method }) => method === "GET")).toHaveLength(2);
  });

  it("at 390 px, « Derniers mouvements » above the list opens them in a drawer", async () => {
    viewport(390);
    const user = userEvent.setup();
    const petit = listing("Petit Pays", 1);
    api(() => Response.json(pageOf([line(petit.id, { type: "LOSS", reason: "LOST", delta: -1, quantityAfter: 0 })])));
    page([petit]);
    // The side panel is hidden below the wide layout (CSS); the link sits above the table there only.
    expect(document.querySelector("[data-slot=stock-panel]")).toHaveClass("hidden");
    const link = screen.getByRole("button", { name: "Derniers mouvements" });
    expect(link).toHaveClass("wide:hidden");
    expect(link.compareDocumentPosition(screen.getByRole("list", { name: "Mes livres" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(link);
    const drawer = await screen.findByRole("dialog", { name: "Derniers mouvements" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "drawer");
    await waitFor(() => expect(linesOf(drawer)).toHaveLength(1));
    expect(drawer).toHaveTextContent("Petit Pays −1");
    expect(drawer).toHaveTextContent("Perdu · Awa");
  });

  it("the row title opens its history; « Afficher plus » loads older lines", async () => {
    viewport(1440);
    const user = userEvent.setup();
    const petit = listing("Petit Pays", 3);
    const munyal = listing("Munyal", 1);
    const first = Array.from({ length: 20 }, (_, i) => line(petit.id, { delta: 1, quantityAfter: 20 - i }));
    const older = [line(petit.id, { type: "OPENING_BALANCE", reason: null, delta: 1, quantityAfter: 1, author: null })];
    api((url) => {
      if (url.startsWith(`/api/v1/seller/listings/${petit.id}/stock-movements`)) return Response.json(url.includes("cursor=") ? pageOf(older) : pageOf(first, "c-suivant"));
      return Response.json(pageOf([]));
    });
    page([petit, munyal]);
    await user.click(within(rowOf("Petit Pays")).getByRole("button", { name: "Historique du stock de « Petit Pays »" }));
    const dialog = await screen.findByRole("dialog", { name: "Petit Pays" });
    expect(dialog).toHaveAttribute("data-overlay-mode", "dialog");
    await waitFor(() => expect(linesOf(dialog)).toHaveLength(20));
    // One book: its lines do not repeat its title.
    expect(dialog.querySelector("[data-slot=movement-change]")!.textContent).toBe("+1");
    expect(within(dialog).getByRole("link", { name: "Modifier ce livre" })).toHaveAttribute("href", `/seller/books/${petit.id}`);

    await user.click(within(dialog).getByRole("button", { name: "Afficher plus" }));
    await waitFor(() => expect(linesOf(dialog)).toHaveLength(21));
    expect(linesOf(dialog)[20]).toContain("Solde d’ouverture");
    expect(within(dialog).queryByRole("button", { name: "Afficher plus" })).not.toBeInTheDocument();
    expect(calls.map(({ url }) => url)).toContain(`/api/v1/seller/listings/${petit.id}/stock-movements?cursor=c-suivant`);
  });

  it("at 390 px a book's history is a drawer", async () => {
    viewport(390);
    const user = userEvent.setup();
    const petit = listing("Petit Pays", 1);
    api(() => Response.json(pageOf([line(petit.id, {})])));
    page([petit]);
    await user.click(within(rowOf("Petit Pays")).getByRole("button", { name: "Historique du stock de « Petit Pays »" }));
    const drawer = await screen.findByRole("dialog", { name: "Petit Pays" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "drawer");
    await waitFor(() => expect(linesOf(drawer)).toHaveLength(1));
  });

  it("at 390 px nothing is read before the link is tapped (the side panel is hidden)", async () => {
    viewport(390);
    const user = userEvent.setup();
    const petit = listing("Petit Pays", 1);
    api(() => Response.json(pageOf([line(petit.id, {})])));
    page([petit]);
    // Let any effect run: the hidden « Derniers mouvements » of the side panel must not fetch.
    await waitFor(() => expect(screen.getByRole("button", { name: "Derniers mouvements" })).toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Derniers mouvements" }));
    const drawer = await screen.findByRole("dialog", { name: "Derniers mouvements" });
    await waitFor(() => expect(linesOf(drawer)).toHaveLength(1));
    expect(calls.map(({ url }) => url)).toEqual(["/api/v1/seller/stock-movements"]);
  });

  it("an « Afficher plus » that comes back after another book opened is dropped", async () => {
    viewport(1440);
    const user = userEvent.setup();
    const a = listing("Munyal", 3);
    const b = listing("Petit Pays", 2);
    const aFirst = Array.from({ length: 20 }, (_, i) => line(a.id, { delta: 1, quantityAfter: 20 - i }));
    const aOlder = [line(a.id, { type: "OPENING_BALANCE", reason: null, delta: 1, quantityAfter: 1, author: null, note: "ligne de Munyal" })];
    const bFirst = Array.from({ length: 20 }, (_, i) => line(b.id, { delta: 1, quantityAfter: 40 - i }));
    let release: () => void = () => {};
    // A's next page is held until the test lets it go: it comes back late.
    const late = new Promise<Response>((resolve) => {
      release = () => resolve(Response.json(pageOf(aOlder)));
    });
    api((url) => {
      if (url.startsWith(`/api/v1/seller/listings/${a.id}/stock-movements?cursor=`)) return late as unknown as Response;
      if (url.startsWith(`/api/v1/seller/listings/${a.id}/`)) return Response.json(pageOf(aFirst, "c-a"));
      if (url.startsWith(`/api/v1/seller/listings/${b.id}/`)) return Response.json(pageOf(bFirst, url.includes("cursor=") ? null : "c-b"));
      return Response.json(pageOf([]));
    });
    page([a, b]);

    await user.click(within(rowOf("Munyal")).getByRole("button", { name: "Historique du stock de « Munyal »" }));
    let dialog = await screen.findByRole("dialog", { name: "Munyal" });
    await waitFor(() => expect(linesOf(dialog)).toHaveLength(20));
    await user.click(within(dialog).getByRole("button", { name: "Afficher plus" }));
    await user.click(within(dialog).getByRole("button", { name: "Fermer" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(within(rowOf("Petit Pays")).getByRole("button", { name: "Historique du stock de « Petit Pays »" }));
    dialog = await screen.findByRole("dialog", { name: "Petit Pays" });
    await waitFor(() => expect(linesOf(dialog)).toHaveLength(20));
    release();
    await new Promise((resolve) => setTimeout(resolve, 20));
    // A's older line never lands in B's history, and B keeps its own cursor.
    expect(linesOf(dialog)).toHaveLength(20);
    expect(dialog).not.toHaveTextContent("Solde d’ouverture");
    await user.click(within(dialog).getByRole("button", { name: "Afficher plus" }));
    await waitFor(() => expect(calls.map(({ url }) => url)).toContain(`/api/v1/seller/listings/${b.id}/stock-movements?cursor=c-b`));
  });

  it("a failed « Afficher plus » says so and retries", async () => {
    viewport(1440);
    const user = userEvent.setup();
    const petit = listing("Petit Pays", 3);
    const first = Array.from({ length: 20 }, (_, i) => line(petit.id, { delta: 1, quantityAfter: 20 - i }));
    const older = [line(petit.id, { type: "OPENING_BALANCE", reason: null, delta: 1, quantityAfter: 1, author: null })];
    let fail = true;
    api((url) => {
      if (url.includes("cursor=")) return fail ? new Response(null, { status: 500 }) : Response.json(pageOf(older));
      if (url.startsWith(`/api/v1/seller/listings/${petit.id}/`)) return Response.json(pageOf(first, "c-suivant"));
      return Response.json(pageOf([]));
    });
    page([petit]);
    await user.click(within(rowOf("Petit Pays")).getByRole("button", { name: "Historique du stock de « Petit Pays »" }));
    const dialog = await screen.findByRole("dialog", { name: "Petit Pays" });
    await waitFor(() => expect(linesOf(dialog)).toHaveLength(20));
    await user.click(within(dialog).getByRole("button", { name: "Afficher plus" }));
    expect(await within(dialog).findByText(/Les mouvements n’ont pas pu être chargés/)).toBeInTheDocument();
    expect(linesOf(dialog)).toHaveLength(20);
    fail = false;
    await user.click(within(dialog).getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(linesOf(dialog)).toHaveLength(21));
    expect(within(dialog).queryByText(/Les mouvements n’ont pas pu être chargés/)).not.toBeInTheDocument();
  });

  it("a shop whose history is refused (403) says so once, no « Réessayer »; the title still opens the book", async () => {
    viewport(1440);
    const user = userEvent.setup();
    const petit = listing("Petit Pays", 1);
    api(() => Response.json({ error: { code: "SHOP_NOT_APPROVED" } }, { status: 403 }));
    page([petit]);
    const latest = document.querySelector<HTMLElement>("[data-slot=latest-movements]")!;
    expect(await within(latest).findByText("L’historique du stock n’est pas disponible pour votre boutique.")).toBeInTheDocument();
    expect(within(latest).queryByRole("button", { name: "Réessayer" })).not.toBeInTheDocument();
    await user.click(within(rowOf("Petit Pays")).getByRole("button", { name: "Historique du stock de « Petit Pays »" }));
    const dialog = await screen.findByRole("dialog", { name: "Petit Pays" });
    expect(await within(dialog).findByText("L’historique du stock n’est pas disponible pour votre boutique.")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Réessayer" })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Modifier ce livre" })).toHaveAttribute("href", `/seller/books/${petit.id}`);
  });

  it("a list that cannot be read says so and retries", async () => {
    viewport(1440);
    const user = userEvent.setup();
    let fail = true;
    api(() => (fail ? new Response(null, { status: 500 }) : Response.json(pageOf([]))));
    page([listing("Petit Pays", 1)]);
    const latest = document.querySelector<HTMLElement>("[data-slot=latest-movements]")!;
    expect(await within(latest).findByText(/Les mouvements n’ont pas pu être chargés/)).toBeInTheDocument();
    fail = false;
    await user.click(within(latest).getByRole("button", { name: "Réessayer" }));
    expect(await within(latest).findByText("Aucun mouvement pour l’instant.")).toBeInTheDocument();
  });
});
