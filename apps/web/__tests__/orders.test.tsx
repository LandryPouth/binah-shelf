import type { Order, OrderList, OrderSummary } from "@binah/openapi-client";
import { ORDER_STATUSES, ORDER_TABS } from "@binah/shared";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
import messages from "../messages/fr.json";
import { timelineOf } from "./order-timeline-fixture";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
  usePathname: () => "/orders",
  useSearchParams: () => new URLSearchParams(),
}));
const toast = { error: vi.fn(), info: vi.fn(), success: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { OrdersList, orderDay, sinceMonth } = await import("@/components/orders/orders-list");
const { OrderView } = await import("@/components/cart/order-view");
const { OrderStatus } = await import("@/components/orders/order-status");
const { orderTabOf, receiveKey, statusKey } = await import("@/lib/orders");
const { CLIENT_NAMESPACES, pickMessages } = await import("@/lib/client-messages");

/** As the browser gets it: only the segment's message groups, so a missing one shows. */
function renderSegment(ui: ReactElement, locale: "fr" | "en" = "fr") {
  const onError = vi.fn();
  const all = locale === "fr" ? messages : (english as unknown as typeof messages);
  const result = render(
    <NextIntlClientProvider locale={locale} messages={pickMessages(all, CLIENT_NAMESPACES.orders)} onError={onError} timeZone="Africa/Douala">
      {ui}
    </NextIntlClientProvider>,
  );
  return { ...result, onError };
}

const fetchMock = vi.fn<typeof fetch>();
const urlOf = (input: Parameters<typeof fetch>[0]) => (typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function row(n: number, status: OrderSummary["status"] = "PAID", mode: OrderSummary["mode"] = "SELLER_DELIVERY"): OrderSummary {
  return {
    ref: `BNH-2611-${String(n).padStart(4, "0")}`,
    status,
    mode,
    store: { slug: "page-237", name: "Page 237", district: "Bastos", address: null },
    titles: ["Les Impatientes", "Petit Pays"],
    languages: ["fr", "fr"],
    covers: [
      { title: "Les Impatientes", author: "Djaïli Amadou Amal", photoUrl: null },
      { title: "Petit Pays", author: "Gaël Faye", photoUrl: null },
    ],
    count: 2,
    totalXaf: 14_000,
    createdAt: new Date(Date.UTC(2026, 10, 26 - (n % 20), 9)).toISOString(),
    holdExpiresAt: new Date(Date.UTC(2026, 10, 26 - (n % 20), 9, 15)).toISOString(),
  };
}

const firstPage: OrderList = {
  items: Array.from({ length: 20 }, (_, i) => row(i + 1, i === 0 ? "READY_FOR_HANDOVER" : i === 1 ? "PAYMENT_EXPIRED" : "PAID", i === 0 ? "CUSTOMER_PICKUP" : "SELLER_DELIVERY")),
  nextCursor: "next-1",
  counts: { all: 25, active: 23, received: 0 },
  since: "2026-03-04T10:00:00.000Z",
};

let observed: Array<(entries: Array<{ isIntersecting: boolean }>) => void> = [];
beforeEach(() => {
  // The page names the year of the first order only once it is another one: the clock stays in the orders' year.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-12T14:00:00.000Z") });
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  observed = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
        observed.push(callback);
      }
      observe() {}
      disconnect() {}
    },
  );
  toast.error.mockReset();
  toast.success.mockReset();
  refresh.mockReset();
  push.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("« Mes commandes » (story 07-05, boards Commandes and Commandes-mobile)", () => {
  it("tabs and counts: « Toutes · 25 », « En cours · 23 », « Reçues · 0 », never « Litige »; the eyebrow counts since the first month", () => {
    const { onError } = renderSegment(<OrdersList list={firstPage} firstName="Aïcha" />);
    expect(screen.getByText("Aïcha · 25 commandes depuis mars")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Mes commandes" })).toBeInTheDocument();
    const tabs = within(screen.getByRole("tablist", { name: "Filtrer les commandes" })).getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Toutes · 25", "En cours · 23", "Reçues · 0"]);
    expect(screen.queryByText(/Litige/)).toBeNull();
    // The board's « En route » block with the code is epic 09's.
    expect(screen.queryByText(/En route/)).toBeNull();
    expect(onError).not.toHaveBeenCalled();
  });

  it("the year after, the eyebrow names the year of the first order", () => {
    vi.setSystemTime(new Date("2027-01-01T08:00:00.000Z"));
    renderSegment(<OrdersList list={firstPage} firstName="Aïcha" />);
    expect(screen.getByText("Aïcha · 25 commandes depuis mars 2026")).toBeInTheDocument();
  });

  it("list and order page: one row per order, its covers, titles, « Page 237 · BNH-… », status and total, opening the order; delivery or pickup only, never who delivers", () => {
    renderSegment(<OrdersList list={firstPage} firstName="Aïcha" />);
    const rows = within(screen.getByRole("list", { name: "Mes commandes" })).getAllByRole("listitem");
    expect(rows).toHaveLength(20);
    const first = within(rows[0]!).getByRole("link", { name: "Ouvrir la commande BNH-2611-0001" });
    expect(first).toHaveAttribute("href", "/orders/BNH-2611-0001");
    expect(first).toHaveTextContent("Les Impatientes, Petit Pays");
    expect(first).toHaveTextContent("Page 237 · BNH-2611-0001");
    expect(first).toHaveTextContent("Prête · à retirer");
    expect(first).toHaveTextContent("14 000 F");
    expect(rows[1]).toHaveTextContent("Réservation terminée · livres remis en rayon");
    expect(rows[2]).toHaveTextContent("Payée · en attente de la boutique");
    expect(document.body.textContent).not.toMatch(/coursier|livreur/i);
  });

  it("scrolled to the end, the second page loads and is added; another tab loads its own first page", async () => {
    fetchMock.mockResolvedValueOnce(json({ items: [row(21), row(22), row(23), row(24), row(25)], nextCursor: null, counts: firstPage.counts, since: firstPage.since }));
    renderSegment(<OrdersList list={firstPage} firstName="Aïcha" />);
    await act(async () => observed.at(-1)!([{ isIntersecting: true }]));
    await waitFor(() => expect(within(screen.getByRole("list", { name: "Mes commandes" })).getAllByRole("listitem")).toHaveLength(25));
    expect(urlOf(fetchMock.mock.calls[0]![0])).toBe("/api/v1/orders?status=all&cursor=next-1");

    fetchMock.mockResolvedValueOnce(json({ items: [row(3)], nextCursor: null, counts: { all: 25, active: 23, received: 0 }, since: firstPage.since }));
    fireEvent.mouseDown(screen.getByRole("tab", { name: "En cours · 23" }));
    fireEvent.click(screen.getByRole("tab", { name: "En cours · 23" }));
    await waitFor(() => expect(within(screen.getByRole("list", { name: "Mes commandes" })).getAllByRole("listitem")).toHaveLength(1));
    expect(urlOf(fetchMock.mock.calls[1]![0])).toBe("/api/v1/orders?status=active");
  });

  it("the end in view and « Voir la suite » at once ask for the next page once: no page twice, no row repeated", async () => {
    let answer!: (value: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => (answer = resolve)));
    renderSegment(<OrdersList list={firstPage} firstName="Aïcha" />);
    const more = screen.getByRole("button", { name: "Voir la suite" });
    act(() => {
      observed.at(-1)!([{ isIntersecting: true }]);
      fireEvent.click(more);
    });
    await act(async () => answer(json({ items: [row(21), row(22), row(23), row(24), row(25)], nextCursor: null, counts: firstPage.counts, since: firstPage.since })));
    await waitFor(() => expect(within(screen.getByRole("list", { name: "Mes commandes" })).getAllByRole("listitem")).toHaveLength(25));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("the eyebrow's month: the year as Douala reads it (31 Dec 23:30 UTC is already January there)", () => {
    expect(sinceMonth("2025-12-31T23:30:00.000Z", "fr", new Date("2026-03-01T12:00:00.000Z"))).toBe("janvier");
    expect(sinceMonth("2025-12-31T22:30:00.000Z", "fr", new Date("2026-03-01T12:00:00.000Z"))).toBe("décembre 2025");
  });

  it("a tab with nothing says so; no order at all is the empty state « Pas encore de commande » with « Chercher un livre »", async () => {
    fetchMock.mockResolvedValueOnce(json({ items: [], nextCursor: null, counts: firstPage.counts, since: firstPage.since }));
    const { unmount } = renderSegment(<OrdersList list={firstPage} firstName="Aïcha" />);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Reçues · 0" }));
    fireEvent.click(screen.getByRole("tab", { name: "Reçues · 0" }));
    expect(await screen.findByText("Aucune commande reçue pour l’instant.")).toBeInTheDocument();
    unmount();

    renderSegment(<OrdersList list={{ items: [], nextCursor: null, counts: { all: 0, active: 0, received: 0 }, since: null }} firstName="Aïcha" />);
    expect(screen.getByText("Pas encore de commande")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Chercher un livre" })).toHaveAttribute("href", "/search");
  });

  it("a long status wraps, never cut (story 16-04: « Payée · en attente de la bout… » at 390 px)", () => {
    renderSegment(<OrderStatus order={{ status: "PAID", mode: "SELLER_DELIVERY" }} />);
    const pill = document.querySelector('[data-slot="order-status"]')!;
    expect(pill.textContent).toBe("Payée · en attente de la boutique");
    for (const node of [pill, ...pill.querySelectorAll("*")]) {
      expect(node.className.split(/\s+/)).not.toEqual(expect.arrayContaining([expect.stringMatching(/^(truncate|text-ellipsis|whitespace-nowrap|line-clamp-\d|h-6\.5)$/)]));
    }
    // Two lines never turn the pill into an oval: a fixed radius token, not rounded-full (review 16-04).
    expect(pill.className.split(/\s+/)).toContain("rounded-field");
    expect(pill.className.split(/\s+/)).not.toContain("rounded-full");
  });

  it("one rule under the tabs, as on « Demandes »: the list sizes to its tabs and the active line lies on its border (review 16-04)", () => {
    renderSegment(<OrdersList list={firstPage} firstName="Aïcha" />);
    const list = screen.getByRole("tablist", { name: "Filtrer les commandes" });
    const listClasses = list.className.split(/\s+/);
    expect(listClasses).toEqual(expect.arrayContaining(["border-b", "border-line", "group-data-horizontal/tabs:h-auto"]));
    expect(listClasses).not.toContain("group-data-horizontal/tabs:h-8");
    for (const tab of within(list).getAllByRole("tab")) {
      const classes = tab.className.split(/\s+/);
      expect(classes).toContain("group-data-horizontal/tabs:after:-bottom-px");
      expect(classes).not.toContain("group-data-horizontal/tabs:after:bottom-[-5px]");
    }
    // The first row draws no top rule of its own under the tab bar's (browser pass 16-04).
    expect(screen.getByRole("list", { name: "Mes commandes" }).className.split(/\s+/)).toContain("[&>li:first-child>*]:border-t-0");
  });

  it("in English: the tabs, the statuses and the eyebrow", () => {
    const { onError } = renderSegment(<OrdersList list={firstPage} firstName="Aïcha" />, "en");
    expect(screen.getByText("Aïcha · 25 orders since March")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Ongoing · 23" })).toBeInTheDocument();
    expect(screen.getAllByText("Ready · to collect")).toHaveLength(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it("the helpers: a tab of the address or « Toutes »; « Prête » says delivery or pickup; two ways to receive; the day in Douala", () => {
    expect(orderTabOf("active")).toBe("active");
    expect(orderTabOf(["received"])).toBe("received");
    expect(orderTabOf("litige")).toBe("all");
    expect(orderTabOf(undefined)).toBe("all");
    expect(statusKey({ status: "READY_FOR_HANDOVER", mode: "SELLER_DELIVERY" })).toBe("READY_FOR_HANDOVER_DELIVERY");
    expect(statusKey({ status: "READY_FOR_HANDOVER", mode: "CUSTOMER_PICKUP" })).toBe("READY_FOR_HANDOVER_PICKUP");
    expect(receiveKey("SELLER_DELIVERY")).toBe("delivery");
    expect(receiveKey("CUSTOMER_PICKUP")).toBe("pickup");
    const now = new Date("2026-12-12T22:30:00.000Z");
    expect(orderDay("2026-12-12T23:10:00.000Z", "fr", "Aujourd’hui", new Date("2026-12-12T23:30:00.000Z"))).toBe("Aujourd’hui");
    expect(orderDay("2026-11-09T09:00:00.000Z", "fr", "Aujourd’hui", now)).toBe("9 nov.");
    expect(orderDay("2025-11-09T09:00:00.000Z", "fr", "Aujourd’hui", now)).toBe("9 nov. 2025");
    // On /en, British day-month through the shared module, never « Nov 9 » (story 12-03 met 07-05).
    expect(orderDay("2026-11-09T09:00:00.000Z", "en", "Today", now)).toBe("9 Nov");
    expect(orderDay("2025-11-09T09:00:00.000Z", "en", "Today", now)).toBe("9 Nov 2025");
    // Every status is in « Toutes »; « Reçues » holds the handed-over orders (story 09-01), never an active one.
    expect([...ORDER_TABS.all].sort()).toEqual([...ORDER_STATUSES].sort());
    expect(ORDER_TABS.received).toEqual(["HANDED_OVER"]);
    expect(ORDER_TABS.active).not.toContain("HANDED_OVER");
  });
});

const order: Order = {
  timeline: timelineOf({ status: "PENDING_PAYMENT" }),
  ref: "BNH-1212-0006",
  status: "PENDING_PAYMENT",
  mode: "SELLER_DELIVERY",
  store: { slug: "page-237", name: "Page 237", district: "Bastos", address: "Rue 1.839, Bastos" },
  items: [{ listingId: "00000000-0000-4000-8000-000000000001", quantity: 1, unitPriceXaf: 6000, title: "Les Impatientes", author: "Djaïli Amadou Amal", editionLabel: null, isbn: null, language: "fr", condition: "GOOD", photoUrl: null }],
  booksXaf: 6000,
  deliveryFeeXaf: 1000,
  serviceFeeXaf: 0,
  totalXaf: 7000,
  holdExpiresAt: "2026-12-12T13:32:00.000Z",
  createdAt: "2026-12-12T13:17:00.000Z",
  handover: {
    zoneLabel: "Bastos, Nlongkak",
    delayLabel: "Demain",
    delay: null,
    restOfCity: null,
    pickupWindow: null,
    recipientName: "Aïcha N.",
    recipientPhone: "+237690123456",
    district: "Bastos",
    addressLine: "Rue 1.839, portail bleu",
    landmark: null,
    pickupAddress: null,
    pickupSlot: null,
  },
  history: [{ from: null, to: "PENDING_PAYMENT", at: "2026-12-12T13:17:00.000Z" }],
  contact: null,
  handoverCode: null,
  handedOverAt: null,
  handoverCodeRenewalsLeft: null,
  handoverBlocked: false,
  handedOverByAdmin: false,
};

describe("an order's page (story 07-05)", () => {
  it("pending: reserved until 14 h 32, « Annuler la commande » asks first, then cancels and reads the page again", async () => {
    fetchMock.mockResolvedValueOnce(json({ ...order, status: "CANCELLED" }));
    const { onError } = renderSegment(<OrderView order={order} readerName="Aïcha N." />);
    expect(screen.getByText("En attente de paiement")).toBeInTheDocument();
    expect(screen.getByText("Vos livres sont réservés jusqu’à 14 h 32.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Mes commandes" })).toHaveAttribute("href", "/orders");
    const summary = screen.getByRole("complementary");
    expect(summary).toHaveTextContent("Livraison");
    expect(summary).not.toHaveTextContent(/coursier|livreur/i);
    // Story 09-02: « Où en est la commande » replaces 07-05's history; nothing reached yet while it awaits payment.
    expect(screen.queryByRole("region", { name: "Où en est la commande" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remettre dans le panier" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Annuler la commande" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Vos livres sont remis en rayon");
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Annuler la commande" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Commande annulée. Vos livres sont remis en rayon."));
    expect(urlOf(fetchMock.mock.calls[0]![0])).toBe("/api/v1/orders/BNH-1212-0006/cancel");
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: "POST" });
    expect(refresh).toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it("a refused cancel (it expired meanwhile) says why from its code and reads the page again", async () => {
    fetchMock.mockResolvedValueOnce(json({ error: { code: "ORDER_NOT_CANCELLABLE", message: "Cette commande ne peut plus être annulée." } }, 409));
    renderSegment(<OrderView order={order} readerName="Aïcha N." />);
    fireEvent.click(screen.getByRole("button", { name: "Annuler la commande" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Annuler la commande" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Cette commande ne peut plus être annulée."));
    expect(refresh).toHaveBeenCalled();
  });

  it("in English, a refusal is said in English (never the API's French), and an unknown code says the action failed", async () => {
    fetchMock.mockResolvedValueOnce(json({ error: { code: "ORDER_NOT_CANCELLABLE", message: "Cette commande ne peut plus être annulée." } }, 409));
    renderSegment(<OrderView order={order} readerName="Aïcha N." />, "en");
    fireEvent.click(screen.getByRole("button", { name: english.orders.cancel.action }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: english.orders.cancel.confirm }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("This order can no longer be cancelled."));

    toast.error.mockReset();
    fetchMock.mockResolvedValueOnce(json({ error: { code: "SOMETHING_NEW", message: "Une phrase en français." } }, 409));
    fireEvent.click(screen.getByRole("button", { name: english.orders.cancel.action }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: english.orders.cancel.confirm }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(english.orders.cancel.failed));
    expect(toast.error).not.toHaveBeenCalledWith("Une phrase en français.");
  });

  it("expired: its history, « Remettre dans le panier », and a toast naming the copy no longer available", async () => {
    const expired: Order = {
      ...order,
      status: "PAYMENT_EXPIRED",
      history: [...order.history, { from: "PENDING_PAYMENT", to: "PAYMENT_EXPIRED", at: "2026-12-12T13:32:00.000Z" }],
      timeline: { steps: [], end: { status: "PAYMENT_EXPIRED", at: "2026-12-12T13:32:00.000Z" } },
    };
    fetchMock.mockResolvedValueOnce(json({ added: [{ listingId: "00000000-0000-4000-8000-000000000001", quantity: 1 }], unavailable: [{ listingId: "00000000-0000-4000-8000-000000000002", title: "Petit Pays" }] }));
    renderSegment(<OrderView order={expired} readerName="Aïcha N." />);
    expect(screen.getAllByText("Réservation terminée · livres remis en rayon")[0]).toBeInTheDocument();
    expect(screen.queryByText(/réservés jusqu’à/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Annuler la commande" })).toBeNull();
    // Its end in « Où en est la commande » (story 09-02), with its time in Douala, and no step.
    const timeline = screen.getByRole("region", { name: "Où en est la commande" });
    expect(timeline).toHaveTextContent("Réservation terminée : livres remis en rayon");
    expect(timeline).toHaveTextContent("12 déc. · 14 h 32");
    expect(within(timeline).queryByRole("listitem")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Remettre dans le panier" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(toast.success.mock.calls[0]![0]).toBe("1 livre remis dans le panier.");
    expect(toast.success.mock.calls[0]![1]).toMatchObject({ description: "Plus disponible : Petit Pays." });
    expect(urlOf(fetchMock.mock.calls[0]![0])).toBe("/api/v1/orders/BNH-1212-0006/back-to-cart");
  });

  it("back to cart with nothing left says so and names each book (a deleted copy too), and a cart of another shop says why", async () => {
    const cancelled: Order = { ...order, status: "CANCELLED" };
    fetchMock.mockResolvedValueOnce(
      json({
        added: [],
        unavailable: [
          { listingId: "00000000-0000-4000-8000-000000000001", title: "Les Impatientes" },
          { listingId: null, title: "Ville cruelle" },
        ],
      }),
    );
    renderSegment(<OrderView order={cancelled} readerName="Aïcha N." />);
    fireEvent.click(screen.getByRole("button", { name: "Remettre dans le panier" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Plus aucun de ces livres n’est disponible.", { description: "Plus disponible : Les Impatientes, Ville cruelle." }));

    fetchMock.mockResolvedValueOnce(json({ error: { code: "CART_OTHER_SHOP", message: "Votre panier contient déjà les livres d'une autre boutique." } }, 409));
    fireEvent.click(screen.getByRole("button", { name: "Remettre dans le panier" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.orders.refused.CART_OTHER_SHOP));
  });

  it("a paid order offers neither cancel nor back to cart", () => {
    renderSegment(<OrderView order={{ ...order, status: "PAID" }} readerName="Aïcha N." />);
    expect(screen.getByText("Payée · en attente de la boutique")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("the copy's language once ordered (story 15-15)", () => {
  const book = { listingId: "00000000-0000-4000-8000-000000000001", quantity: 1, unitPriceXaf: 6000, title: "Deep Work", author: "Cal Newport", editionLabel: null, isbn: null, condition: "GOOD" as const, photoUrl: null };
  const ordered = (...languages: (string | null)[]): Order => ({ ...order, items: languages.map((language) => ({ ...book, language })) });
  const said = () => Array.from(document.querySelectorAll("[data-slot=copy-language]")).map((el) => el.textContent);

  it("the order page says each line's language from the order, even the page's own (criterion 5)", () => {
    const { onError } = renderSegment(<OrderView order={ordered("fr", "en")} readerName="Aïcha N." />);
    expect(said()).toEqual(["Langue : Français", "Langue : Anglais"]);
    expect(onError).not.toHaveBeenCalled();
  });

  it("no language kept: nothing said, no empty label (criterion 6)", () => {
    renderSegment(<OrderView order={ordered(null)} readerName="Aïcha N." />);
    expect(said()).toEqual([]);
    expect(document.body.textContent).not.toMatch(/Langue|non précisée/);
  });

  it("« Mes commandes » names the language only when it is not the page's (criterion 8)", () => {
    const list: OrderList = { ...firstPage, items: [{ ...row(1), titles: ["Deep Work", "Deep Work", "Petit Pays"], languages: ["en", "fr", null] }], nextCursor: null };
    renderSegment(<OrdersList list={list} firstName="Aïcha" />);
    expect(screen.getByRole("link", { name: "Ouvrir la commande BNH-2611-0001" })).toHaveTextContent("Deep Work (anglais), Deep Work, Petit Pays");
  });

  it("in English, the French copy is the one named (criterion 8)", () => {
    const list: OrderList = { ...firstPage, items: [{ ...row(1), titles: ["Deep Work", "Deep Work"], languages: ["en", "fr"] }], nextCursor: null };
    renderSegment(<OrdersList list={list} firstName="Aïcha" />, "en");
    expect(screen.getByRole("link", { name: /BNH-2611-0001/ })).toHaveTextContent("Deep Work, Deep Work (French)");
  });

  it("« Remettre dans le panier » names the language of the titles it could not add (criterion 8)", async () => {
    fetchMock.mockResolvedValueOnce(
      json({
        added: [],
        unavailable: [
          { listingId: null, title: "Deep Work", language: "en" },
          { listingId: null, title: "Deep Work", language: "fr" },
          { listingId: null, title: "Ville cruelle", language: null },
        ],
      }),
    );
    renderSegment(<OrderView order={{ ...order, status: "CANCELLED" }} readerName="Aïcha N." />);
    fireEvent.click(screen.getByRole("button", { name: "Remettre dans le panier" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Plus aucun de ces livres n’est disponible.", { description: "Plus disponible : Deep Work (anglais), Deep Work, Ville cruelle." }));
  });
});
