import type { Checkout, Order } from "@binah/openapi-client";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
import messages from "../messages/fr.json";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
  usePathname: () => "/checkout",
  useSearchParams: () => new URLSearchParams(),
}));
const toast = { error: vi.fn(), info: vi.fn(), success: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { CheckoutView } = await import("@/components/checkout/checkout-view");
const { OrderView } = await import("@/components/cart/order-view");
const { CartView } = await import("@/components/cart/cart-view");
const { cartKeyOf, orderBody, zoneServes } = await import("@/lib/checkout");
const { CLIENT_NAMESPACES, pickMessages } = await import("@/lib/client-messages");

/** As the browser gets it: only the segment's message groups, so a missing one shows. */
function renderSegment(segment: keyof typeof CLIENT_NAMESPACES, ui: ReactElement, locale: "fr" | "en" = "fr") {
  const onError = vi.fn();
  const result = render(
    <NextIntlClientProvider locale={locale} messages={pickMessages(locale === "en" ? english : messages, CLIENT_NAMESPACES[segment])} onError={onError}>
      {ui}
    </NextIntlClientProvider>,
  );
  return { ...result, onError };
}

const fetchMock = vi.fn<typeof fetch>();
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const bodyOf = (call: number) => JSON.parse(fetchMock.mock.calls[call]![1]?.body as string) as Record<string, unknown>;
const urlOf = (input: Parameters<typeof fetch>[0]) => (typeof input === "string" ? input : input instanceof URL ? input.href : input.url);

const BASTOS = "00000000-0000-4000-8000-0000000000b1";
const REST = "00000000-0000-4000-8000-0000000000b2";
const SAVED = "00000000-0000-4000-8000-0000000000a1";
const IMPATIENTES = "00000000-0000-4000-8000-000000000001";
const PETIT_PAYS = "00000000-0000-4000-8000-000000000002";
/** The lines the page shows, as « Payer » sends them (review round 2). */
const SHOWN_KEY = `${IMPATIENTES}:1,${PETIT_PAYS}:1`;

function copy(listingId: string, title: string, priceXaf: number) {
  return {
    copy: {
      listingId,
      book: { slug: title.toLowerCase().replace(/\s+/g, "-"), title, author: "Djaïli Amadou Amal" },
      store: { slug: "page-237", name: "Page 237", district: "Bastos" },
      condition: "NEW" as const,
      photoUrl: null,
      priceXaf,
      inStock: true,
      withdrawn: false,
    },
    quantity: 1,
    available: 1,
    state: "OK" as const,
  };
}

const options: NonNullable<Checkout["options"]> = {
  zones: [
    { id: BASTOS, mode: "SELLER_DELIVERY", label: "Bastos, Nlongkak", districts: ["Bastos", "Nlongkak"], restOfCity: false, city: "YAOUNDE", delay: "NEXT_DAY", feeXaf: 1000 },
    { id: REST, mode: "SELLER_PARTNER_DELIVERY", label: "Reste de Yaoundé", districts: [], restOfCity: true, city: "YAOUNDE", delay: "WITHIN_48H", feeXaf: 2000 },
  ],
  pickup: {
    address: "Rue 1.839, Bastos",
    district: "Bastos",
    note: "en face de la pharmacie",
    slots: [
      { key: "2026-12-12-am", label: "Samedi 12 déc. · 9 h – 12 h", date: "2026-12-12", weekday: 6, today: false, from: 540, to: 720 },
      { key: "2026-12-12-pm", label: "Samedi 12 déc. · 12 h – 19 h", date: "2026-12-12", weekday: 6, today: false, from: 720, to: 1140 },
    ],
  },
  paused: null,
};

const checkout: Checkout = {
  cart: {
    store: { slug: "page-237", name: "Page 237", district: "Bastos", city: "YAOUNDE" },
    items: [copy(IMPATIENTES, "Les Impatientes", 7500), copy(PETIT_PAYS, "Petit Pays", 5500)],
    booksXaf: 13_000,
    count: 2,
    suggestions: [],
  },
  options,
  addresses: [],
};

const order: Order = {
  ref: "BNH-1212-0001",
  status: "PENDING_PAYMENT",
  mode: "SELLER_DELIVERY",
  store: { slug: "page-237", name: "Page 237", district: "Bastos", address: "Rue 1.839, Bastos" },
  items: [],
  booksXaf: 13_000,
  deliveryFeeXaf: 1000,
  totalXaf: 14_000,
  holdExpiresAt: "2026-12-12T09:15:00.000Z",
  createdAt: "2026-12-12T09:00:00.000Z",
  handover: {
    zoneLabel: "Bastos, Nlongkak",
    delayLabel: "Demain",
    recipientName: "Aïcha N.",
    recipientPhone: "+237690123456",
    district: "Bastos",
    addressLine: "Rue 1.839, portail bleu",
    landmark: "après la pharmacie",
    pickupAddress: null,
    pickupSlot: null,
    delay: "NEXT_DAY",
    restOfCity: null,
    pickupWindow: null,
  },
  history: [{ from: null, to: "PENDING_PAYMENT", at: "2026-12-12T09:00:00.000Z" }],
  contact: null,
};

/** « Payer 14 000 F »: `formatXaf` groups digits with narrow no-break spaces. */
const payButton = (total: string) => screen.getAllByRole("button", { name: new RegExp(`^Payer ${total.replace(/ /g, "\\s")}$`) })[0]!;
const type = (label: string, value: string) => fireEvent.change(screen.getAllByLabelText(label)[0]!, { target: { value } });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  toast.error.mockReset();
  push.mockReset();
  refresh.mockReset();
});

describe("/checkout (story 07-04, boards Checkout and Checkout-mobile)", () => {
  it("delivery: the shop's modes with their fees, a new address with its phone, « Payer 14 000 F » sends the zone and the fee shown, then the order page", async () => {
    fetchMock.mockResolvedValueOnce(json(201, order));
    const { onError } = renderSegment("checkout", <CheckoutView checkout={checkout} />);
    expect(screen.getAllByRole("heading", { level: 1 })[0]).toHaveTextContent("Votre commande chez Page 237");
    const modes = screen.getAllByRole("radiogroup", { name: "Comment recevoir vos livres ?" })[0]!;
    expect(modes).toHaveTextContent("Livraison par la boutique");
    expect(modes).toHaveTextContent("Bastos, Nlongkak · Demain");
    expect(modes).toHaveTextContent("Coursier partenaire de la boutique");
    expect(modes).toHaveTextContent("Partout à Yaoundé · Sous 48 h");
    expect(modes).toHaveTextContent("Retrait à la boutique");
    expect(screen.queryByText(/Payer avec/)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Où vous livrer/ })).toBeInTheDocument();
    // The summary's rows, each with its amount (review round 2): the lines, « Livres », the mode's
    // fee and « Total à payer », not only the button's total.
    const summary = screen.getByRole("complementary");
    const lines = within(summary).getByRole("list", { name: "Les livres de la commande" });
    expect(within(lines).getAllByRole("listitem").map((li) => li.textContent?.replace(/\s/g, " "))).toEqual([
      expect.stringMatching(/^Les Impatientes.*7 500 F$/),
      expect.stringMatching(/^Petit Pays.*5 500 F$/),
    ]);
    const row = (term: string) => within(summary).getByText(term, { selector: "dt" }).nextElementSibling?.textContent?.replace(/\s/g, " ");
    expect(row("Livres")).toBe("13 000 F");
    expect(row("Livraison par la boutique")).toBe("1 000 F");
    expect(row("Total à payer")).toBe("14 000 F");
    expect(screen.getByText(/Vos 2 livres sont réservés 15 minutes à partir du moment où vous payez/)).toBeInTheDocument();
    expect(screen.getByText(/En payant, vous acceptez les conditions de Page 237/)).toBeInTheDocument();

    type("Nom", "Aïcha N.");
    type("Téléphone (pour le livreur)", "6 90 12 34 56");
    fireEvent.click(screen.getAllByRole("radio", { name: "Bastos" })[0]!);
    type("Adresse", "Rue 1.839, portail bleu");
    type("Repère pour trouver la maison", "après la pharmacie");
    await act(async () => fireEvent.click(payButton("14 000 F")));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/orders/BNH-1212-0001"));
    expect(bodyOf(0)).toEqual({
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      mode: "SELLER_DELIVERY",
      zoneId: BASTOS,
      feeXaf: 1000,
      booksXaf: 13_000,
      cartKey: SHOWN_KEY,
      acceptTerms: true,
      address: { name: "Aïcha N.", phone: "6 90 12 34 56", district: "Bastos", addressLine: "Rue 1.839, portail bleu", landmark: "après la pharmacie" },
    });
    expect(onError).not.toHaveBeenCalled();
  });

  it("delivery then pickup: step 02 becomes « Quand passez-vous ? », the fee « Gratuit », the total the books'; « Payer » sends the slot and the recipient", async () => {
    fetchMock.mockResolvedValueOnce(json(201, { ...order, mode: "CUSTOMER_PICKUP" }));
    renderSegment("checkout", <CheckoutView checkout={checkout} />);
    fireEvent.click(screen.getAllByRole("radio", { name: /Retrait à la boutique/ })[0]!);
    expect(screen.getByRole("heading", { name: /Quand passez-vous/ })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Où vous livrer/ })).not.toBeInTheDocument();
    expect(screen.getByText("Rue 1.839, Bastos · en face de la pharmacie")).toBeInTheDocument();
    const summary = screen.getByRole("complementary");
    expect(within(summary).getByText("Gratuit")).toBeInTheDocument();
    expect(summary).toHaveTextContent("13 000 F");

    fireEvent.click(screen.getAllByRole("radio", { name: "Samedi 12 déc. · 12\u00A0h – 19\u00A0h" })[0]!);
    type("Nom", "Aïcha N.");
    type("Téléphone", "690123456");
    await act(async () => fireEvent.click(payButton("13 000 F")));
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(bodyOf(0)).toMatchObject({ mode: "CUSTOMER_PICKUP", feeXaf: 0, pickupSlot: "2026-12-12-pm", recipient: { name: "Aïcha N.", phone: "690123456" } });
    expect(bodyOf(0)).not.toHaveProperty("zoneId");
  });

  it("a saved address the zone serves comes first, chosen: « Payer » sends its id; the name and phone prefill a pickup", async () => {
    fetchMock.mockResolvedValueOnce(json(201, order));
    const saved = { id: SAVED, label: "Maison", recipientName: "Aïcha N.", phone: "+237690123456", city: "YAOUNDE" as const, district: "Bastos", addressLine: "Rue 1.839", landmark: "portail bleu" };
    renderSegment("checkout", <CheckoutView checkout={{ ...checkout, addresses: [saved] }} />);
    const savedList = screen.getAllByRole("radiogroup", { name: "Vos adresses" })[0]!;
    expect(within(savedList).getByRole("radio", { name: /Maison · Bastos/ })).toBeChecked();
    expect(savedList).toHaveTextContent("+237 6 90 12 34 56");
    expect(screen.queryByLabelText("Adresse")).not.toBeInTheDocument();
    await act(async () => fireEvent.click(payButton("14 000 F")));
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(bodyOf(0)).toMatchObject({ mode: "SELLER_DELIVERY", zoneId: BASTOS, feeXaf: 1000, addressId: SAVED });
    expect(bodyOf(0)).not.toHaveProperty("address");

    fireEvent.click(screen.getAllByRole("radio", { name: /Retrait à la boutique/ })[0]!);
    expect(screen.getAllByLabelText("Nom")[0]).toHaveValue("Aïcha N.");
    expect(screen.getAllByLabelText("Téléphone")[0]).toHaveValue("+237 6 90 12 34 56");
  });

  it("a phone that is not from Cameroon: « Numéro camerounais attendu (6XX XX XX XX). », nothing sent", async () => {
    renderSegment("checkout", <CheckoutView checkout={checkout} />);
    type("Nom", "Aïcha N.");
    type("Téléphone (pour le livreur)", "12345");
    fireEvent.click(screen.getAllByRole("radio", { name: "Bastos" })[0]!);
    type("Adresse", "Rue 1");
    await act(async () => fireEvent.click(payButton("14 000 F")));
    expect(screen.getAllByText("Numéro camerounais attendu (6XX XX XX XX).").length).toBeGreaterThan(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a phone the API refuses (400 cameroonPhone) is said under its field in the page's words, never a raw key (review 12-02 round 1, P1-1)", async () => {
    fetchMock.mockResolvedValueOnce(json(400, { error: { code: "VALIDATION_FAILED", message: "Certaines informations envoyées sont invalides.", details: [{ field: "recipient.phone", rules: ["cameroonPhone"] }] } }));
    const { onError } = renderSegment("checkout", <CheckoutView checkout={checkout} />);
    fireEvent.click(screen.getAllByRole("radio", { name: /Retrait à la boutique/ })[0]!);
    fireEvent.click(screen.getAllByRole("radio", { name: "Samedi 12 déc. · 12\u00A0h – 19\u00A0h" })[0]!);
    type("Nom", "Aïcha N.");
    type("Téléphone", "690123456");
    await act(async () => fireEvent.click(payButton("13 000 F")));
    expect((await screen.findAllByText(messages.validation.cameroonPhone)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/validation\./)).toBeNull();
    expect(onError).not.toHaveBeenCalled();
  });

  it("409 HANDOVER_CHANGED: its code's sentence, the new fee and total show, and the retry keeps the same key", async () => {
    const changed = { ...options, zones: [{ ...options.zones[0]!, feeXaf: 1500 }, options.zones[1]!] };
    fetchMock
      .mockResolvedValueOnce(json(409, { error: { code: "HANDOVER_CHANGED", message: "Les modes de remise de la boutique ont changé. Vérifiez votre choix avant de payer.", details: { options: changed } } }))
      .mockResolvedValueOnce(json(201, order));
    renderSegment("checkout", <CheckoutView checkout={checkout} />);
    type("Nom", "Aïcha N.");
    type("Téléphone (pour le livreur)", "690123456");
    fireEvent.click(screen.getAllByRole("radio", { name: "Bastos" })[0]!);
    type("Adresse", "Rue 1");
    await act(async () => fireEvent.click(payButton("14 000 F")));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.HANDOVER_CHANGED));
    expect(refresh).toHaveBeenCalled();
    expect(screen.getByRole("complementary")).toHaveTextContent("14 500 F");

    await act(async () => fireEvent.click(payButton("14 500 F")));
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(bodyOf(1)).toMatchObject({ feeXaf: 1500 });
    expect(bodyOf(1).idempotencyKey).toBe(bodyOf(0).idempotencyKey);
  });

  it("a lost answer (503): an error toast, and « Payer » again sends the same key, so the API answers with the one order (moved from the cart, story 07-01)", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 503 })).mockResolvedValueOnce(json(201, order));
    renderSegment("checkout", <CheckoutView checkout={checkout} />);
    fireEvent.click(screen.getAllByRole("radio", { name: /Retrait à la boutique/ })[0]!);
    type("Nom", "Aïcha N.");
    type("Téléphone", "690123456");
    await act(async () => fireEvent.click(payButton("13 000 F")));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(push).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(payButton("13 000 F")));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/orders/BNH-1212-0001"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(urlOf(fetchMock.mock.calls[0]![0])).toBe("/api/v1/orders");
    expect(bodyOf(0).idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(bodyOf(1).idempotencyKey).toBe(bodyOf(0).idempotencyKey);
  });

  it("409 CART_CHANGED (a line or a price changed since the page): its code's sentence (story 12-02), the page reloads its total, and « Payer » sends the new total with the same key (review round 1, P2)", async () => {
    const message = "Votre panier a changé : ses livres font maintenant 13 500 F. Vérifiez le total avant de payer.";
    fetchMock.mockResolvedValueOnce(json(409, { error: { code: "CART_CHANGED", message, details: { booksXaf: 13_500 } } })).mockResolvedValueOnce(json(201, order));
    const { rerender } = renderSegment("checkout", <CheckoutView checkout={checkout} />);
    fireEvent.click(screen.getAllByRole("radio", { name: /Retrait à la boutique/ })[0]!);
    type("Nom", "Aïcha N.");
    type("Téléphone", "690123456");
    await act(async () => fireEvent.click(payButton("13 000 F")));
    // The new books' total the API sent is in the sentence (review 12-02 round 1, P3).
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/^Votre panier a changé : ses livres font maintenant 13\s500 F\./)));
    expect(toast.error).not.toHaveBeenCalledWith(message);
    expect(refresh).toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(bodyOf(0)).toMatchObject({ booksXaf: 13_000, cartKey: SHOWN_KEY });

    // The refreshed server page hands the view the cart as it is now (a third book, another total).
    const added = copy("00000000-0000-4000-8000-000000000003", "Munyal", 500);
    const now: Checkout = { ...checkout, cart: { ...checkout.cart, items: [...checkout.cart.items, added], booksXaf: 13_500 } };
    rerender(
      <NextIntlClientProvider locale="fr" messages={pickMessages(messages, CLIENT_NAMESPACES.checkout)}>
        <CheckoutView checkout={now} />
      </NextIntlClientProvider>,
    );
    await act(async () => fireEvent.click(payButton("13 500 F")));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/orders/BNH-1212-0001"));
    expect(bodyOf(1)).toMatchObject({ booksXaf: 13_500, cartKey: `${SHOWN_KEY},00000000-0000-4000-8000-000000000003:1` });
    expect(bodyOf(1).idempotencyKey).toBe(bodyOf(0).idempotencyKey);
  });

  it("one key per visit: after an order is made, the page is left, and another visit of /checkout mounts a new view with a new key (review rounds 1 and 2)", async () => {
    fetchMock.mockImplementation(async () => json(201, order));
    const pickup = async () => {
      fireEvent.click(screen.getAllByRole("radio", { name: /Retrait à la boutique/ })[0]!);
      type("Nom", "Aïcha N.");
      type("Téléphone", "690123456");
      await act(async () => fireEvent.click(payButton("13 000 F")));
    };
    const first = renderSegment("checkout", <CheckoutView checkout={checkout} />);
    await pickup();
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    first.unmount();
    // Another visit after the order is made: a new view, a new key (a key kept across visits would
    // answer a new cart with the old order).
    renderSegment("checkout", <CheckoutView checkout={checkout} />);
    await pickup();
    await waitFor(() => expect(push).toHaveBeenCalledTimes(2));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(bodyOf(1).idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(bodyOf(1).idempotencyKey).not.toBe(bodyOf(0).idempotencyKey);
  });

  it("a line sold meanwhile (409 COPIES_UNAVAILABLE): back to the cart, which marks it", async () => {
    fetchMock.mockResolvedValueOnce(json(409, { error: { code: "COPIES_UNAVAILABLE", message: "Un livre de votre panier n'est plus disponible en cette quantité.", details: { listingIds: [] } } }));
    renderSegment("checkout", <CheckoutView checkout={checkout} />);
    fireEvent.click(screen.getAllByRole("radio", { name: /Retrait à la boutique/ })[0]!);
    type("Nom", "Aïcha N.");
    type("Téléphone", "690123456");
    await act(async () => fireEvent.click(payButton("13 000 F")));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/cart"));
    expect(toast.error).toHaveBeenCalledWith(messages.errors.COPIES_UNAVAILABLE);

    // /cart reads the cart again: the line sold meanwhile is marked, the other is not (review round 2).
    const sold = { ...checkout.cart.items[1]!, available: 0, state: "SOLD_OUT" as const, copy: { ...checkout.cart.items[1]!.copy, inStock: false } };
    renderSegment("cart", <CartView cart={{ ...checkout.cart, items: [checkout.cart.items[0]!, sold], booksXaf: 7500 }} shop={{ href: "/stores/page-237", where: "Bastos, Yaoundé" }} />);
    const rows = within(screen.getByRole("list", { name: "Les livres de votre panier" })).getAllByRole("listitem");
    expect(rows[1]).toHaveAttribute("data-state", "SOLD_OUT");
    expect(rows[1]).toHaveTextContent("Plus en stock");
    expect(rows[0]).not.toHaveAttribute("data-state", "SOLD_OUT");
    expect(rows[0]).not.toHaveTextContent("Plus en stock");
  });

  it("« Reste de Yaoundé »: a free district field, not chips; « Payer » sends the district typed (review round 2)", async () => {
    fetchMock.mockResolvedValueOnce(json(201, order));
    renderSegment("checkout", <CheckoutView checkout={checkout} />);
    fireEvent.click(screen.getAllByRole("radio", { name: /Coursier partenaire de la boutique/ })[0]!);
    expect(screen.queryByRole("radio", { name: "Bastos" })).not.toBeInTheDocument();
    type("Nom", "Aïcha N.");
    type("Téléphone (pour le livreur)", "690123456");
    type("Quartier", "Mvog-Mbi");
    type("Adresse", "Rue 2");
    await act(async () => fireEvent.click(payButton("15 000 F")));
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(bodyOf(0)).toMatchObject({ mode: "SELLER_PARTNER_DELIVERY", zoneId: REST, feeXaf: 2000, address: { district: "Mvog-Mbi", addressLine: "Rue 2" } });
  });

  it("« Reste de Yaoundé » refuses a district another zone delivers: « Ce quartier n’est pas livré par ce mode. », nothing sent", async () => {
    renderSegment("checkout", <CheckoutView checkout={checkout} />);
    fireEvent.click(screen.getAllByRole("radio", { name: /Coursier partenaire de la boutique/ })[0]!);
    type("Nom", "Aïcha N.");
    type("Téléphone (pour le livreur)", "690123456");
    type("Quartier", "bastos");
    type("Adresse", "Rue 2");
    await act(async () => fireEvent.click(payButton("15 000 F")));
    expect(screen.getAllByText("Ce quartier n’est pas livré par ce mode.").length).toBeGreaterThan(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("the shop paused while the page was open (409 SHOP_PAUSED): its code's sentence (story 12-02), the page reloads, and its options as they are now hide « Payer » (review round 2)", async () => {
    const message = "Cette boutique a mis ses commandes en pause jusqu’au 26 déc.";
    fetchMock.mockResolvedValueOnce(json(409, { error: { code: "SHOP_PAUSED", message, details: { until: "2026-12-26" } } }));
    const { rerender } = renderSegment("checkout", <CheckoutView checkout={checkout} />);
    fireEvent.click(screen.getAllByRole("radio", { name: /Retrait à la boutique/ })[0]!);
    type("Nom", "Aïcha N.");
    type("Téléphone", "690123456");
    await act(async () => fireEvent.click(payButton("13 000 F")));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.errors.SHOP_PAUSED));
    expect(toast.error).not.toHaveBeenCalledWith(message);
    expect(refresh).toHaveBeenCalled();

    // The refreshed server page hands the view the shop's options as they are now: paused.
    const paused: Checkout = { ...checkout, options: { ...options, paused: { until: "2026-12-26", note: null } } };
    rerender(
      <NextIntlClientProvider locale="fr" messages={pickMessages(messages, CLIENT_NAMESPACES.checkout)}>
        <CheckoutView checkout={paused} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("complementary")).toHaveTextContent("Commandes en pause jusqu’au 26 déc.");
    expect(screen.queryByRole("button", { name: /^Payer/ })).not.toBeInTheDocument();
  });

  it("on a phone (boards Checkout-mobile, Checkout-recevoir-mobile): « Commander · Chez Page 237 · 2 livres », the rows « Recevoir » and « Adresse » opening their drawers, the saved addresses with « + Nouvelle adresse », the hold note and the glass bar « Payer » (review round 2)", async () => {
    const saved = { id: SAVED, label: "Maison", recipientName: "Aïcha N.", phone: "+237690123456", city: "YAOUNDE" as const, district: "Bastos", addressLine: "Rue 1.839", landmark: null };
    const view = <CheckoutView checkout={{ ...checkout, addresses: [saved] }} />;
    const { container, unmount } = renderSegment("checkout", view);
    // The phone's parts: everything `desktop:hidden` (both layouts are in the DOM, CSS picks one).
    const phone = [...container.querySelectorAll<HTMLElement>(".desktop\\:hidden")];
    const header = phone.find((el) => el.tagName === "HEADER")!;
    expect(header).toHaveTextContent("Commande");
    expect(within(header).getByRole("heading", { level: 1 })).toHaveTextContent("Commander");
    expect(header).toHaveTextContent("Chez Page 237 · 2 livres");
    const rows = phone.find((el) => el.querySelector("button") && el.textContent?.includes("Recevoir"))!;
    expect(within(rows).getByRole("button", { name: /Recevoir.*Livraison par la boutique.*1\s000\sF/ })).toBeInTheDocument();
    expect(within(rows).getByRole("button", { name: /Adresse.*Bastos, Rue 1\.839.*Aïcha N\./ })).toBeInTheDocument();
    expect(phone.some((el) => el.textContent === "Vos livres sont réservés 15 min pendant le paiement. L’argent n’est versé à la boutique qu’après la remise du colis.")).toBe(true);
    expect(screen.queryByText(/Payer avec/)).not.toBeInTheDocument();
    // The glass bar: the total and « Payer 14 000 F ».
    const bar = phone.find((el) => el.textContent?.startsWith("Total"))!;
    expect(bar).toHaveTextContent(/Total\s*14\s000\sF/);
    expect(within(bar).getByRole("button", { name: /^Payer 14\s000\sF$/ })).toBeInTheDocument();

    // « Recevoir » opens the modes' drawer; « Adresse » the saved addresses with « + Nouvelle adresse ».
    fireEvent.click(within(rows).getByRole("button", { name: /Recevoir/ }));
    const modes = await screen.findByRole("dialog", { name: "Recevoir" });
    expect(within(modes).getByRole("radiogroup", { name: "Comment recevoir vos livres ?" })).toHaveTextContent("Retrait à la boutique");
    unmount();
    const again = renderSegment("checkout", view);
    const rowsAgain = [...again.container.querySelectorAll<HTMLElement>(".desktop\\:hidden")].find((el) => el.querySelector("button") && el.textContent?.includes("Recevoir"))!;
    fireEvent.click(within(rowsAgain).getByRole("button", { name: /Adresse/ }));
    const addresses = await screen.findByRole("dialog", { name: "Adresse" });
    const list = within(addresses).getByRole("radiogroup", { name: "Vos adresses" });
    expect(within(list).getByRole("radio", { name: /Maison · Bastos/ })).toBeChecked();
    expect(within(list).getByRole("radio", { name: "+ Nouvelle adresse" })).toBeInTheDocument();
  });

  it("a paused shop: « Commandes en pause jusqu’au 26 déc. », no « Payer »", () => {
    renderSegment("checkout", <CheckoutView checkout={{ ...checkout, options: { ...options, paused: { until: "2026-12-26", note: null } } }} />);
    expect(screen.getByRole("complementary")).toHaveTextContent("Commandes en pause jusqu’au 26 déc.");
    expect(screen.queryByRole("button", { name: /^Payer/ })).not.toBeInTheDocument();
  });

  it("the order page after « Payer »: « Commande créée · paiement à venir », the mode, its fee and the address", () => {
    renderSegment("cart", <OrderView order={order} readerName="Aïcha N." />);
    expect(screen.getByText("Commande créée · paiement à venir")).toBeInTheDocument();
    const summary = screen.getByRole("complementary");
    // Owner's decision of 12/12/2026: a buyer reads « Livraison », never who delivers.
    expect(summary).toHaveTextContent("Livraison");
    expect(summary).not.toHaveTextContent("par la boutique");
    expect(summary).toHaveTextContent("1 000 F");
    // An order is read later: its delay says what was bought, never « Demain » (story 12-08, review P3).
    expect(summary).toHaveTextContent("Bastos, Nlongkak · Livraison le lendemain");
    expect(summary).not.toHaveTextContent("Demain");
    expect(summary).toHaveTextContent("Aïcha N. · Rue 1.839, portail bleu, Bastos");
    expect(summary).toHaveTextContent("Repère : après la pharmacie");
  });

  it("the rules the page shares with the API: a « reste de la ville » zone never serves a district another zone names; the body carries the fee and the books total shown", () => {
    expect(zoneServes(options.zones, options.zones[1]!, "YAOUNDE", "bastos")).toBe(false);
    expect(zoneServes(options.zones, options.zones[1]!, "YAOUNDE", "Mvog-Mbi")).toBe(true);
    expect(zoneServes(options.zones, options.zones[0]!, "YAOUNDE", "Étoa")).toBe(false);
    expect(orderBody(options, { mode: { kind: "zone", zoneId: REST }, addressId: SAVED }, "k", { booksXaf: 13_000, cartKey: SHOWN_KEY })).toEqual({
      idempotencyKey: "k",
      feeXaf: 2000,
      booksXaf: 13_000,
      cartKey: SHOWN_KEY,
      acceptTerms: true,
      mode: "SELLER_PARTNER_DELIVERY",
      zoneId: REST,
      addressId: SAVED,
    });
    // The lines as the API writes them: `listingId:quantity`, sorted, whatever the cart's order.
    expect(cartKeyOf({ items: [{ ...copy(PETIT_PAYS, "Petit Pays", 5500), quantity: 2 }, copy(IMPATIENTES, "Les Impatientes", 7500)] })).toBe(`${IMPATIENTES}:1,${PETIT_PAYS}:2`);
  });
});

describe("/en/checkout and the order page in English (story 12-03, criterion 1)", () => {
  // Words the French screens write and the English ones never should (the fixtures' data aside).
  const FRENCH = /\b(Payer|Gratuit|Retrait|Livraison|Commande|Samedi|Récapitulatif|boutique|déc\.)\b|«|»| F\b/;

  it("each zone renders without French markers: slots built from their fields, prices in FCFA", () => {
    const { onError } = renderSegment("checkout", <CheckoutView checkout={checkout} />, "en");
    fireEvent.click(screen.getAllByRole("radio", { name: /Pickup at the bookshop/ })[0]!);
    expect(screen.getAllByRole("radio", { name: "Saturday 12 Dec · 09:00 – 12:00" })[0]).toBeInTheDocument();
    expect(screen.getAllByRole("radio", { name: "Saturday 12 Dec · 12:00 – 19:00" })[0]).toBeInTheDocument();
    const summary = screen.getByRole("complementary");
    expect(summary).toHaveTextContent("13,000 FCFA");
    const text = document.body.textContent!.replace("en face de la pharmacie", "");
    expect(text).not.toMatch(FRENCH);
    expect(onError).not.toHaveBeenCalled();
  });

  it("the order page: the status from the catalogue, the hold's end on a 24-hour clock", () => {
    const { onError } = renderSegment("cart", <OrderView order={order} readerName="Aïcha N." />, "en");
    // The status sits under the title since 07-05 (`OrderStatus`), in the catalogue's words.
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Order BNH");
    expect(document.body).toHaveTextContent("Awaiting payment");
    expect(screen.getByRole("complementary")).toHaveTextContent("1,000 FCFA");
    // The delay reads in English from the order's facts (story 12-08); the address is the reader's own words.
    expect(screen.getByText("Bastos, Nlongkak · Next-day delivery")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Tomorrow/);
    const text = document.body.textContent!.replace(/Rue 1\.839, portail bleu|après la pharmacie/g, "");
    expect(text).not.toMatch(FRENCH);
    expect(onError).not.toHaveBeenCalled();
  });
});

describe("an order's handover in the page's language, from its facts (story 12-08)", () => {
  const pickupOrder: Order = {
    ...order,
    mode: "CUSTOMER_PICKUP",
    deliveryFeeXaf: 0,
    totalXaf: 13_000,
    handover: {
      ...order.handover!,
      zoneLabel: null,
      delayLabel: null,
      district: null,
      addressLine: null,
      landmark: null,
      delay: null,
      pickupAddress: "Rue 1.839, Bastos",
      pickupSlot: "Samedi 12 déc. · 9 h – 12 h",
      pickupWindow: { day: "2026-12-12", weekday: 6, from: 540, to: 720 },
    },
  };
  const restOrder: Order = { ...order, handover: { ...order.handover!, zoneLabel: "Reste de Yaoundé", delayLabel: "Sous 48 h", delay: "WITHIN_48H", restOfCity: "YAOUNDE" } };

  it("/en: the pickup half-day, a city's rest and its delay in English", () => {
    const pickup = renderSegment("cart", <OrderView order={pickupOrder} readerName="Aïcha N." />, "en");
    expect(screen.getByText(/^Saturday 12 Dec · 09:00 – 12:00 · Rue 1\.839, Bastos$/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Samedi|déc\./);
    expect(pickup.onError).not.toHaveBeenCalled();
    pickup.unmount();

    const rest = renderSegment("cart", <OrderView order={restOrder} readerName="Aïcha N." />, "en");
    // A city's rest reads as it was sold (« Rest of », never « Anywhere in »: other zones name some districts).
    expect(screen.getByText("Rest of Yaoundé · Delivery within 48 hours")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Reste de|Sous 48|Anywhere/);
    expect(rest.onError).not.toHaveBeenCalled();
  });

  it("/fr: the same facts in French", () => {
    const pickup = renderSegment("cart", <OrderView order={pickupOrder} readerName="Aïcha N." />, "fr");
    expect(screen.getByText(/^Samedi 12 déc\. · 9\sh\s–\s12\sh · Rue 1\.839, Bastos$/)).toBeInTheDocument();
    pickup.unmount();
    renderSegment("cart", <OrderView order={restOrder} readerName="Aïcha N." />, "fr");
    expect(screen.getByText("Reste de Yaoundé · Livraison sous 48 heures")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Partout/);
  });

  it("an old delivery order whose labels the migration could not read shows them as they were frozen", () => {
    const old: Order = { ...order, handover: { ...order.handover!, zoneLabel: "Reste du monde", delayLabel: "Bientôt", delay: null, restOfCity: null } };
    const { onError } = renderSegment("cart", <OrderView order={old} readerName="Aïcha N." />, "en");
    expect(screen.getByText("Reste du monde · Bientôt")).toBeInTheDocument();
    expect(onError).not.toHaveBeenCalled();
  });

  it("an old order whose label the migration could not read shows that label as it was frozen", () => {
    const old: Order = { ...pickupOrder, handover: { ...pickupOrder.handover!, pickupSlot: "Samedi · le matin", pickupWindow: null } };
    const { onError } = renderSegment("cart", <OrderView order={old} readerName="Aïcha N." />, "en");
    expect(screen.getByText("Samedi · le matin · Rue 1.839, Bastos")).toBeInTheDocument();
    expect(onError).not.toHaveBeenCalled();
  });
});

