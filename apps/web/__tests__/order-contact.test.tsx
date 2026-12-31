import type { Order, SellerParcel } from "@binah/openapi-client";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
import messages from "../messages/fr.json";
import { timelineOf } from "./order-timeline-fixture";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/orders/BNH-1212-0001",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() } }));

const { OrderView } = await import("@/components/cart/order-view");
const { ParcelView } = await import("@/components/seller/parcel/parcel-view");
const { CLIENT_NAMESPACES, pickMessages } = await import("@/lib/client-messages");

type Locale = "fr" | "en";
/** As the browser gets it: only the segment's message groups, so a missing one shows as an error. */
function renderSegment(segment: keyof typeof CLIENT_NAMESPACES, ui: ReactElement, locale: Locale = "fr") {
  const onError = vi.fn();
  const all = locale === "fr" ? messages : (english as unknown as typeof messages);
  const result = render(
    <NextIntlClientProvider locale={locale} messages={pickMessages(all, CLIENT_NAMESPACES[segment])} onError={onError} timeZone="Africa/Douala">
      {ui}
    </NextIntlClientProvider>,
  );
  return { ...result, onError };
}

const SHOP_DIGITS = "237699123456";
const BUYER_PHONE = "+237690123434";

/** Aïcha's accepted delivery order BNH-1212-0001 at Page 237 (criterion 5). */
function order(over: Partial<Order> = {}): Order {
  const merged: Omit<Order, "timeline"> & Partial<Pick<Order, "timeline">> = {
    ref: "BNH-1212-0001",
    status: "ACCEPTED",
    mode: "SELLER_DELIVERY",
    store: { slug: "page-237", name: "Page 237", district: "Bastos", address: "Rue 1.839, Bastos" },
    items: [{ listingId: null, quantity: 1, unitPriceXaf: 6500, title: "Les Impatientes", author: "Djaïli Amadou Amal", editionLabel: null, isbn: null, language: "fr", condition: "GOOD", photoUrl: null }],
    booksXaf: 6500,
    deliveryFeeXaf: 1500,
    totalXaf: 8000,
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
      delay: null,
      restOfCity: null,
      pickupWindow: null,
    },
    history: [
      { from: null, to: "PENDING_PAYMENT", at: "2026-12-12T09:00:00.000Z" },
      { from: "PENDING_PAYMENT", to: "PAID", at: "2026-12-12T09:02:00.000Z" },
      { from: "PAID", to: "ACCEPTED", at: "2026-12-12T09:30:00.000Z" },
    ],
    contact: { whatsapp: SHOP_DIGITS },
    handoverCode: null,
    handedOverAt: null,
    handoverCodeRenewalsLeft: null,
    handoverBlocked: false,
    handedOverByAdmin: false,
    ...over,
  };
  return { timeline: timelineOf(merged), ...merged };
}

/** Page 237's parcel of Mireille's order, accepted. */
function parcel(over: Partial<SellerParcel> = {}): SellerParcel {
  const merged: Omit<SellerParcel, "timeline"> & Partial<Pick<SellerParcel, "timeline">> = {
    ref: "BNH-1212-0002",
    status: "ACCEPTED",
    mode: "SELLER_DELIVERY",
    shopName: "Page 237",
    itemCount: 1,
    handoverLabel: "Demain",
    delay: null,
    pickupWindow: null,
    pickupAddress: null,
    paidAt: "2026-12-12T09:02:00Z",
    acceptBy: "2026-12-12T11:02:00Z",
    acceptedAt: "2026-12-12T09:30:00Z",
    readyAt: null,
    handedOverAt: null,
    handedOverByAdmin: false,
    handoverBlocked: false,
    items: [{ id: "0b6f3c1e-0000-4000-8000-000000000001", title: "Kirikou", language: "fr", author: "Michel Ocelot", editionLabel: null, condition: "GOOD", quantity: 1, unitPriceXaf: 3500, photoUrl: null, shelfRef: null, pickedAt: null }],
    buyer: { name: "Mireille Tchouta", district: "Etoa-Meki", addressLine: "Rue 1.234", landmark: null, phone: BUYER_PHONE, nthOrder: 1 },
    money: { booksXaf: 3500, deliveryFeeXaf: 2000, commissionRateBps: 1000, commissionXaf: 350, payoutXaf: 5150 },
    ...over,
  };
  return { timeline: timelineOf(merged), ...merged };
}

/** The `href` of a wa.me link, split into its number and its decoded text. */
function waLink(href: string | null) {
  const url = new URL(href ?? "");
  expect(url.origin).toBe("https://wa.me");
  return { digits: url.pathname.slice(1), text: url.searchParams.get("text") };
}
const waLinks = () => [...document.querySelectorAll("a")].filter((a) => a.getAttribute("href")?.includes("wa.me"));
const telLinks = () => [...document.querySelectorAll("a")].filter((a) => a.getAttribute("href")?.startsWith("tel:"));

describe("WhatsApp after the confirmation (story 11-08)", () => {
  it("reader page: paid shows the wait line and no wa.me; accepted shows the button", () => {
    const paid = renderSegment("orders", <OrderView order={order({ status: "PAID", contact: null })} readerName="Aïcha N." />);
    expect(screen.getByText("Vous pourrez écrire à la boutique sur WhatsApp dès qu’elle aura accepté la commande.")).toBeInTheDocument();
    expect(waLinks()).toHaveLength(0);
    expect(document.body.innerHTML).not.toContain("699123456");
    expect(paid.onError).not.toHaveBeenCalled();
    paid.unmount();

    const accepted = renderSegment("orders", <OrderView order={order()} readerName="Aïcha N." />);
    const button = screen.getByRole("link", { name: "Écrire à Page 237 sur WhatsApp" });
    expect(button.getAttribute("target")).toBe("_blank");
    expect(button.getAttribute("rel")).toBe("noopener noreferrer");
    expect(waLink(button.getAttribute("href")).digits).toBe(SHOP_DIGITS);
    expect(screen.getByText("Convenez du lieu et de l’heure de la livraison.")).toBeInTheDocument();
    expect(screen.queryByText(/dès qu’elle aura accepté/)).toBeNull();
    // The number itself is never written out as text on the reader's side.
    expect(document.body.textContent).not.toContain("699123456");
    expect(accepted.onError).not.toHaveBeenCalled();
    accepted.unmount();

    // Story 16-04: a pickup order's line speaks of the pickup, never of a delivery place.
    const pickup = renderSegment("orders", <OrderView order={order({ mode: "CUSTOMER_PICKUP" })} readerName="Aïcha N." />);
    expect(screen.getByText("Confirmez votre passage ou demandez votre chemin.")).toBeInTheDocument();
    expect(document.querySelector('[data-slot="order-whatsapp"]')?.textContent).not.toMatch(/livraison/i);
    expect(pickup.onError).not.toHaveBeenCalled();
  });

  it("reader page: nothing at all for a status that is neither paid nor open", () => {
    for (const status of ["PENDING_PAYMENT", "PAYMENT_EXPIRED", "CANCELLED"] as const) {
      const { unmount } = renderSegment("orders", <OrderView order={order({ status, contact: null })} readerName="Aïcha N." />);
      expect(document.querySelector('[data-slot="order-whatsapp"]')).toBeNull();
      unmount();
    }
  });

  it("seller block: no tel or wa.me before Accepter", () => {
    const paid = renderSegment("sellerParcel", <ParcelView parcel={parcel({ status: "PAID", acceptedAt: null, buyer: { ...parcel().buyer, phone: null } })} />);
    expect(telLinks()).toHaveLength(0);
    expect(waLinks()).toHaveLength(0);
    expect(screen.queryByRole("link", { name: /Appeler/ })).toBeNull();
    expect(screen.getByText("Le numéro de Mireille s’affiche quand vous acceptez la commande.")).toBeInTheDocument();
    expect(paid.onError).not.toHaveBeenCalled();
    paid.unmount();

    const accepted = renderSegment("sellerParcel", <ParcelView parcel={parcel()} />);
    expect(telLinks()).toHaveLength(1);
    const whatsapp = screen.getByRole("link", { name: "Écrire à Mireille sur WhatsApp" });
    expect(whatsapp.getAttribute("rel")).toBe("noopener noreferrer");
    expect(waLink(whatsapp.getAttribute("href")).digits).toBe("237690123434");
    expect(screen.queryByText(/s’affiche quand vous acceptez/)).toBeNull();
    expect(accepted.onError).not.toHaveBeenCalled();
  });

  it("href decodes to the fr / en message, delivery and pickup, both directions", () => {
    const pickupOrder = order({
      mode: "CUSTOMER_PICKUP",
      handover: { ...order().handover!, zoneLabel: null, delayLabel: null, district: null, addressLine: null, landmark: null, pickupAddress: "Rue 1.839, Bastos", pickupSlot: "Samedi · 9 h – 12 h" },
    });
    const pickupParcel = parcel({ mode: "CUSTOMER_PICKUP", handoverLabel: "Samedi · 9 h – 12 h", pickupAddress: "Rue 1.839, Bastos · en face de la pharmacie", buyer: { ...parcel().buyer, district: null, addressLine: null } });
    const cases: Array<{ locale: Locale; ui: ReactElement; segment: keyof typeof CLIENT_NAMESPACES; name: string; digits: string; text: string }> = [
      {
        locale: "fr",
        segment: "orders",
        ui: <OrderView order={order()} readerName="ignored" />,
        name: "Écrire à Page 237 sur WhatsApp",
        digits: SHOP_DIGITS,
        text: "Bonjour Page 237, c’est Aïcha pour la commande BNH-1212-0001 sur Binah Shelf. On convient du lieu et de l’heure de la livraison ?",
      },
      {
        locale: "en",
        segment: "orders",
        ui: <OrderView order={order()} readerName="ignored" />,
        name: "Message Page 237 on WhatsApp",
        digits: SHOP_DIGITS,
        text: "Hello Page 237, this is Aïcha about order BNH-1212-0001 on Binah Shelf. Shall we agree on a place and time for the delivery?",
      },
      {
        locale: "fr",
        segment: "orders",
        ui: <OrderView order={pickupOrder} readerName="ignored" />,
        name: "Écrire à Page 237 sur WhatsApp",
        digits: SHOP_DIGITS,
        text: "Bonjour Page 237, c’est Aïcha pour la commande BNH-1212-0001 sur Binah Shelf. Je passe la retirer : comment trouver la boutique ?",
      },
      {
        locale: "en",
        segment: "orders",
        ui: <OrderView order={pickupOrder} readerName="ignored" />,
        name: "Message Page 237 on WhatsApp",
        digits: SHOP_DIGITS,
        text: "Hello Page 237, this is Aïcha about order BNH-1212-0001 on Binah Shelf. I’m coming to collect it: how do I find the shop?",
      },
      {
        locale: "fr",
        segment: "sellerParcel",
        ui: <ParcelView parcel={parcel()} />,
        name: "Écrire à Mireille sur WhatsApp",
        digits: "237690123434",
        text: "Bonjour Mireille, ici Page 237 pour votre commande BNH-1212-0002 sur Binah Shelf. Où et quand vous livrer ?",
      },
      {
        locale: "en",
        segment: "sellerParcel",
        ui: <ParcelView parcel={parcel()} />,
        name: "Message Mireille on WhatsApp",
        digits: "237690123434",
        text: "Hello Mireille, this is Page 237 about your order BNH-1212-0002 on Binah Shelf. Where and when should we deliver?",
      },
      {
        locale: "fr",
        segment: "sellerParcel",
        ui: <ParcelView parcel={pickupParcel} />,
        name: "Écrire à Mireille sur WhatsApp",
        digits: "237690123434",
        text: "Bonjour Mireille, ici Page 237 pour votre commande BNH-1212-0002 sur Binah Shelf. Votre commande vous attend à la boutique : Rue 1.839, Bastos · en face de la pharmacie.",
      },
      {
        locale: "en",
        segment: "sellerParcel",
        ui: <ParcelView parcel={pickupParcel} />,
        name: "Message Mireille on WhatsApp",
        digits: "237690123434",
        text: "Hello Mireille, this is Page 237 about your order BNH-1212-0002 on Binah Shelf. Your order is waiting for you at the shop: Rue 1.839, Bastos · en face de la pharmacie.",
      },
    ];
    for (const { locale, segment, ui, name, digits, text } of cases) {
      const { unmount, onError } = renderSegment(segment, ui, locale);
      const link = waLink(screen.getByRole("link", { name }).getAttribute("href"));
      expect(link).toEqual({ digits, text });
      // Nothing but the names and the ref: no address of the reader, no amount in the reader's text.
      if (segment === "orders") expect(link.text).not.toMatch(/portail|pharmacie|Nlongkak|8\s?000|6\s?500/);
      expect(onError).not.toHaveBeenCalled();
      unmount();
    }
  });

  it("no button when contact is null", () => {
    // An accepted order whose shop has no phone: no link, no wait line, the page still renders.
    const noShopPhone = renderSegment("orders", <OrderView order={order({ contact: null })} readerName="Aïcha N." />);
    expect(waLinks()).toHaveLength(0);
    expect(document.querySelector('[data-slot="order-whatsapp"]')).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Commande BNH-1212-0001");
    expect(noShopPhone.onError).not.toHaveBeenCalled();
    noShopPhone.unmount();

    // An order of story 07-01 (no recipient): the account's first name greets the shop.
    const oldOrder = renderSegment("orders", <OrderView order={order({ handover: null })} readerName="Aïcha Mballa" />);
    expect(waLink(screen.getByRole("link", { name: "Écrire à Page 237 sur WhatsApp" }).getAttribute("href")).text).toContain("c’est Aïcha pour");
    oldOrder.unmount();

    // The same order on the shop's side, accepted with no recipient phone: neither « Appeler » nor WhatsApp.
    const noBuyerPhone = renderSegment("sellerParcel", <ParcelView parcel={parcel({ buyer: { ...parcel().buyer, phone: null } })} />);
    expect(telLinks()).toHaveLength(0);
    expect(waLinks()).toHaveLength(0);
    expect(screen.queryByText(/s’affiche quand vous acceptez/)).toBeNull();
    expect(noBuyerPhone.onError).not.toHaveBeenCalled();
  });

  it("seller block: follows what the API gave, not a status list of its own", () => {
    // A cancelled parcel: the number will never come, so no « s’affiche quand vous acceptez » line.
    const cancelled = renderSegment("sellerParcel", <ParcelView parcel={parcel({ status: "CANCELLED", buyer: { ...parcel().buyer, phone: null } })} />);
    expect(waLinks()).toHaveLength(0);
    expect(screen.queryByText(/s’affiche quand vous acceptez/)).toBeNull();
    expect(cancelled.onError).not.toHaveBeenCalled();
    cancelled.unmount();

    // The API gave the phone: the button shows, whatever the status says.
    const given = renderSegment("sellerParcel", <ParcelView parcel={parcel({ status: "PAID" })} />);
    expect(waLink(screen.getByRole("link", { name: "Écrire à Mireille sur WhatsApp" }).getAttribute("href")).digits).toBe("237690123434");
    expect(screen.queryByText(/s’affiche quand vous acceptez/)).toBeNull();
    given.unmount();
  });

  it("a number that is not one draws no WhatsApp link and does not throw", () => {
    const reader = renderSegment("orders", <OrderView order={order({ contact: { whatsapp: "abc" } })} readerName="Aïcha N." />);
    expect(waLinks()).toHaveLength(0);
    expect(document.querySelector('[data-slot="order-whatsapp"]')).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Commande BNH-1212-0001");
    reader.unmount();

    renderSegment("sellerParcel", <ParcelView parcel={parcel({ buyer: { ...parcel().buyer, phone: "javascript:alert(1)" } })} />);
    expect(waLinks()).toHaveLength(0);
  });
});
