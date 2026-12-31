import type { Cart, Order } from "@binah/openapi-client";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { answered, loader, wrapped } from "./top-loader-mock";
import { timelineOf } from "./order-timeline-fixture";

const push = vi.fn();
const refresh = vi.fn();
const pathname = "/books/les-impatientes";
const search = new URLSearchParams("listing=00000000-0000-4000-8000-000000000001");
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
  usePathname: () => pathname,
  useSearchParams: () => search,
}));
const toast = { error: vi.fn(), info: vi.fn(), success: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { AddToCart } = await import("@/components/cart/add-to-cart");
const { CartView } = await import("@/components/cart/cart-view");
const { OrderView } = await import("@/components/cart/order-view");
const { doualaTime, orderRefOf } = await import("@/lib/orders");
const { CLIENT_NAMESPACES, pickMessages } = await import("@/lib/client-messages");

/** As the browser gets it: only the segment's message groups, so a missing one shows. */
function renderSegment(segment: keyof typeof CLIENT_NAMESPACES, ui: ReactElement) {
  const onError = vi.fn();
  const result = render(
    <NextIntlClientProvider locale="fr" messages={pickMessages(messages, CLIENT_NAMESPACES[segment])} onError={onError}>
      {ui}
    </NextIntlClientProvider>,
  );
  return { ...result, onError };
}

const fetchMock = vi.fn<typeof fetch>();
const LISTING = "00000000-0000-4000-8000-000000000001";
const LABEL = "Ajouter au panier l’exemplaire de Page 237, Très bon état, 6 500 F";
const urlOf = (input: Parameters<typeof fetch>[0]) => (typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const cart: Cart = {
  store: { slug: "page-237", name: "Page 237", district: "Bastos", city: "YAOUNDE" },
  items: [
    {
      copy: {
        listingId: LISTING,
        book: { slug: "les-impatientes", title: "Les Impatientes", author: "Djaïli Amadou Amal" },
        store: { slug: "page-237", name: "Page 237", district: "Bastos" },
        condition: "VERY_GOOD",
        photoUrl: null,
        photoIsCover: false,
        priceXaf: 6500,
        inStock: true,
        withdrawn: false,
        language: "fr",
      },
      quantity: 2,
      available: 2,
      state: "OK",
    },
  ],
  booksXaf: 13000,
  serviceFeeXaf: 0,
  totalBeforeDeliveryXaf: 13000,
  count: 2,
  suggestions: [],
};
/** The conflict drawer's words for this copy (story 07-02). */
const COPY = { title: "Les Impatientes", seller: { name: "Page 237", city: "Yaoundé" } };

const order: Order = {
  timeline: timelineOf({ status: "PENDING_PAYMENT" }),
  ref: "BNH-0712-0001",
  status: "PENDING_PAYMENT",
  mode: "CUSTOMER_PICKUP",
  store: { slug: "page-237", name: "Page 237", district: "Bastos", address: "Rue Joseph Mballa Eloumden, face à la pharmacie" },
  items: [
    {
      listingId: LISTING,
      quantity: 2,
      unitPriceXaf: 6500,
      title: "Les Impatientes",
      author: "Djaïli Amadou Amal",
      editionLabel: null,
      isbn: null,
      language: "fr",
      condition: "VERY_GOOD",
      photoUrl: null,
    },
  ],
  booksXaf: 13000,
  deliveryFeeXaf: 0,
  serviceFeeXaf: 0,
  totalXaf: 13000,
  // 13 h 32 UTC is 14 h 32 in Douala.
  holdExpiresAt: "2026-12-07T13:32:00.000Z",
  createdAt: "2026-12-07T13:17:00.000Z",
  // An order of story 07-01: no checkout snapshot.
  handover: null,
  history: [{ from: null, to: "PENDING_PAYMENT", at: "2026-12-07T13:17:00.000Z" }],
  contact: null,
  handoverCode: null,
  handedOverAt: null,
  handoverCodeRenewalsLeft: null,
  handoverBlocked: false,
  handedOverByAdmin: false,
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  toast.error.mockReset();
  toast.success.mockReset();
  push.mockReset();
  refresh.mockReset();
});

describe("« Ajouter au panier » on a copy (story 07-01)", () => {
  it("signed-out add opens sign-in with next back to the same copy, and adds nothing", () => {
    const { onError } = renderSegment("addToCart", <AddToCart listingId={LISTING} userId={null} label={LABEL} copy={COPY} />);
    fireEvent.click(screen.getByRole("button", { name: LABEL }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledTimes(1);
    const target = new URL(push.mock.calls[0]![0] as string, "https://binah.test");
    expect(target.pathname).toBe("/books/les-impatientes");
    expect(target.searchParams.get("modal")).toBe("login");
    expect(target.searchParams.get("next")).toBe(`/books/les-impatientes?listing=${LISTING}`);
    expect(onError).not.toHaveBeenCalled();
  });

  it.each([
    ["no offer marked", null],
    ["another offer marked", "00000000-0000-4000-8000-000000000999"],
  ])("signed-out add with %s: next still points at the copy tapped", (_case, marked) => {
    const before = search.toString();
    if (marked === null) search.delete("listing");
    else search.set("listing", marked);
    try {
      renderSegment("addToCart", <AddToCart listingId={LISTING} userId={null} label={LABEL} copy={COPY} />);
      fireEvent.click(screen.getByRole("button", { name: LABEL }));
      const target = new URL(push.mock.calls[0]![0] as string, "https://binah.test");
      expect(target.searchParams.get("modal")).toBe("login");
      expect(target.searchParams.get("next")).toBe(`/books/les-impatientes?listing=${LISTING}`);
    } finally {
      for (const key of [...search.keys()]) search.delete(key);
      for (const [key, value] of new URLSearchParams(before)) search.set(key, value);
    }
  });

  it("signed in: puts one copy, then « Livre ajouté à votre panier. » with « Voir » → /cart", async () => {
    loader.start.mockClear();
    loader.done.mockClear();
    fetchMock.mockImplementation(() => answered(json(200, cart)));
    renderSegment("addToCart", <AddToCart listingId={LISTING} userId="reader-a" label={LABEL} copy={COPY} />);
    fireEvent.click(screen.getByRole("button", { name: LABEL }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    const [input, init] = fetchMock.mock.calls[0]!;
    expect(urlOf(input)).toBe(`/api/v1/cart/items/${LISTING}`);
    expect(init).toMatchObject({ method: "PUT", body: JSON.stringify({ quantity: 1 }) });
    // The top bar runs while the request is on its way (story 16-02).
    expect(wrapped(fetchMock)).toBe(true);
    const [text, options] = toast.success.mock.calls[0]! as [string, { action: { label: string; onClick: () => void } }];
    expect(text).toBe("Livre ajouté à votre panier.");
    expect(options.action.label).toBe("Voir");
    options.action.onClick();
    expect(push).toHaveBeenCalledWith("/cart");
  });

  it("a 409 says its code's sentence, never the API's message (another shop's cart opens the drawer instead, story 07-02; story 12-02)", async () => {
    const message = "Cet exemplaire n'est plus disponible en cette quantité.";
    fetchMock.mockResolvedValue(json(409, { error: { code: "COPY_UNAVAILABLE", message, requestId: "r" } }));
    renderSegment("addToCart", <AddToCart listingId={LISTING} userId="reader-a" label={LABEL} copy={COPY} />);
    fireEvent.click(screen.getByRole("button", { name: LABEL }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.COPY_UNAVAILABLE));
    expect(toast.error).not.toHaveBeenCalledWith(message);
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("/cart then the order page (story 07-01)", () => {
  it("shows the API's lines and total, and « Passer la commande » leads to /checkout, which places the order (story 07-04)", () => {
    const { onError } = renderSegment("cart", <CartView cart={cart} shop={{ href: "/stores/page-237", where: "Bastos, Yaoundé" }} />);
    expect(screen.getByRole("heading", { level: 1, name: "Votre panier" })).toBeInTheDocument();
    const line = within(screen.getByRole("list", { name: "Les livres de votre panier" })).getByRole("listitem");
    expect(line).toHaveTextContent("Les Impatientes");
    expect(line).toHaveTextContent("2 exemplaires");
    // Story 07-02: the line shows the copy's price (board Panier); the total is the API's, in the summary.
    expect(line).toHaveTextContent("6 500 F");
    const summary = screen.getByRole("complementary");
    expect(summary).toHaveTextContent("2 livres");
    expect(summary).toHaveTextContent("13 000 F");
    expect(summary).toHaveTextContent("Au choix, à l’étape suivante");

    // No order is made from the cart any more: both order buttons open the checkout, where « Payer »
    // makes the order with its key (story 07-04; the key's tests moved to checkout.test.tsx).
    fireEvent.click(within(summary).getByRole("button", { name: "Passer la commande" }));
    fireEvent.click(screen.getByRole("button", { name: "Commander" }));
    expect(push.mock.calls).toEqual([["/checkout"], ["/checkout"]]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it("the service fee (story 08-03): its line, « Total estimé » with it, « dont … de frais » in the phone's bar, and what it is behind the « i »", async () => {
    const { onError } = renderSegment("cart", <CartView cart={{ ...cart, serviceFeeXaf: 1690, totalBeforeDeliveryXaf: 14_690 }} shop={null} />);
    const summary = screen.getByRole("complementary");
    const row = (term: string) => within(summary).getByText(term).closest("dt")!.nextElementSibling!.textContent!.replace(/\s/g, " ");
    expect(row("2 livres")).toBe("13 000 F");
    expect(row("Frais de service")).toBe("1 690 F");
    expect(row("Total estimé")).toBe("14 690 F");
    const bar = document.querySelector('[data-slot="cart-bar"]')!.textContent!.replace(/\s/g, " ");
    expect(bar).toContain("14 690 F");
    expect(bar).toContain("dont 1 690 F de frais");

    fireEvent.click(within(summary).getByRole("button", { name: "À quoi servent les frais de service ?" }));
    const why = await screen.findByText(/Ils se calculent sur le prix des livres, jamais sur la livraison\./);
    // The panel is a dialog to a screen reader: it has the line's name.
    expect(screen.getByRole("dialog", { name: "Frais de service" })).toContainElement(why);
    fireEvent.keyDown(why, { key: "Escape" });
    await waitFor(() => expect(screen.queryByText(/jamais sur la livraison/)).toBeNull());
    expect(onError).not.toHaveBeenCalled();
  });

  it("a fee of zero shows no line and no « dont » (story 08-03)", () => {
    renderSegment("cart", <CartView cart={cart} shop={null} />);
    expect(screen.queryByText("Frais de service")).toBeNull();
    expect(document.body.textContent).not.toMatch(/de frais/);
  });

  it("the order page shows the order's own service fee (story 08-03), none for an order with none", () => {
    const { unmount, onError } = renderSegment("orders", <OrderView order={{ ...order, serviceFeeXaf: 1690, totalXaf: 14_690 }} readerName="Aïcha N." />);
    const summary = screen.getByRole("complementary");
    expect(within(summary).getByText("Frais de service").closest("dt")!.nextElementSibling!.textContent!.replace(/\s/g, " ")).toBe("1 690 F");
    expect(within(summary).getByText("Total").nextElementSibling!.textContent!.replace(/\s/g, " ")).toBe("14 690 F");
    fireEvent.click(within(summary).getByRole("button", { name: "À quoi servent les frais de service ?" }));
    expect(screen.getByText(/^Ils couvrent le paiement Mobile Money/)).toBeInTheDocument();
    expect(onError).not.toHaveBeenCalled();
    unmount();
    renderSegment("orders", <OrderView order={order} readerName="Aïcha N." />);
    expect(screen.queryByText("Frais de service")).toBeNull();
  });

  it("the order page's ref: read as the URL gives it, a malformed one is no order (review round 1)", () => {
    expect(orderRefOf("BNH-0712-0001")).toBe("BNH-0712-0001");
    expect(orderRefOf("bnh-0712-0001")).toBe("BNH-0712-0001");
    expect(orderRefOf("BNH-0712-0001%")).toBeNull();
    expect(orderRefOf("%")).toBeNull();
    expect(orderRefOf("BNH%2D0712%2D0001")).toBeNull();
    expect(orderRefOf("../admin")).toBeNull();
  });

  it("an empty cart is board Etats' « Votre panier attend son premier livre. »", () => {
    renderSegment("cart", <CartView cart={{ store: null, items: [], booksXaf: 0, serviceFeeXaf: 0, totalBeforeDeliveryXaf: 0, count: 0, suggestions: [] }} shop={null} />);
    expect(screen.getByRole("heading", { level: 1, name: "Votre panier attend son premier livre." })).toBeInTheDocument();
  });

  it("the order page: « En attente de paiement », the books, the total, the hold's end in Douala time, the pickup address", () => {
    renderSegment("orders", <OrderView order={order} readerName="Aïcha N." />);
    // Story 07-05: the status is the row's pill (board Commandes), under the title.
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Commande BNH-0712-0001");
    expect(screen.getByText("En attente de paiement")).toBeInTheDocument();
    expect(screen.getByText("Vos livres sont réservés jusqu’à 14 h 32.")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Les livres de la commande" })).getByRole("listitem")).toHaveTextContent("Les Impatientes");
    expect(screen.getByRole("complementary")).toHaveTextContent("13 000 F");
    expect(screen.getByText("Retrait à la boutique · Rue Joseph Mballa Eloumden, face à la pharmacie")).toBeInTheDocument();
  });

  it("reads a time as Douala does: « 9 h 05 », whatever the computer's zone", () => {
    expect(doualaTime("2026-12-07T08:05:00.000Z")).toBe("9\u00a0h\u00a005");
    expect(doualaTime("2026-12-07T23:30:00.000Z")).toBe("0\u00a0h\u00a030");
    // English reads the 24-hour clock of the shared format module (story 12-03).
    expect(doualaTime("2026-12-07T23:30:00.000Z", "en")).toBe("00:30");
  });
});

describe("the cart's browser code stays out of server-only modules (story 07-01)", () => {
  it("no client file of the cart imports next/headers or a module built on it", async () => {
    const { readFile } = await import("node:fs/promises");
    const { resolve } = await import("node:path");
    const serverOnly = /from\s+["'](next\/headers|@\/lib\/(api|stores|session|orders))["']/;
    for (const file of ["components/cart/add-to-cart.tsx", "components/cart/cart-view.tsx", "lib/cart.ts"]) {
      const source = await readFile(resolve(process.cwd(), file), "utf8");
      expect(serverOnly.test(source), file).toBe(false);
    }
  });
});
