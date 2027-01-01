import type { Order, SellerParcel } from "@binah/openapi-client";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
import messages from "../messages/fr.json";
import { timelineOf } from "./order-timeline-fixture";

/** Story 08-13: the order's page and the shop's parcel say where the money stands, and nothing when it cannot be read. */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/orders/BNH-1612-0042",
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error("notFound");
  },
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));
vi.mock("@/i18n/navigation", async () => {
  const actual = await vi.importActual<typeof import("@/i18n/navigation")>("@/i18n/navigation");
  return { ...actual, useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }) };
});
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/lib/session", () => ({ requireSession: async () => ({ user: { name: "Aïcha N." } }) }));
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const REF = "BNH-1612-0042";
const order = (status: Order["status"]) =>
  ({
    ref: REF,
    status,
    mode: "CUSTOMER_PICKUP",
    timeline: { steps: [], end: null, moments: [] },
    store: { slug: "page-237", name: "Page 237", district: "Bastos", address: "Rue 1.839" },
    items: [],
    booksXaf: 13_000,
    deliveryFeeXaf: 1000,
    serviceFeeXaf: 1690,
    totalXaf: 15_690,
    holdExpiresAt: "2026-12-16T10:15:00.000Z",
    createdAt: "2026-12-16T10:00:00.000Z",
    handedOverAt: status === "HANDED_OVER" ? "2026-12-16T14:04:00.000Z" : null,
    handover: null,
  }) as unknown as Order;
const parcelOf = (): SellerParcel => {
  const parcel: Omit<SellerParcel, "timeline"> = {
    ref: REF,
    status: "HANDED_OVER",
    mode: "CUSTOMER_PICKUP",
    shopName: "Page 237",
    itemCount: 0,
    handoverLabel: "Demain",
    delay: "NEXT_DAY",
    pickupWindow: null,
    pickupAddress: "Rue 1.839",
    paidAt: "2026-12-16T10:02:00Z",
    acceptBy: "2026-12-16T12:02:00Z",
    acceptedAt: "2026-12-16T10:40:00Z",
    readyAt: "2026-12-16T11:00:00Z",
    handedOverAt: "2026-12-16T14:04:00Z",
    handedOverByAdmin: false,
    handoverBlocked: false,
    items: [],
    buyer: { name: "Aïcha N.", district: "Bastos", addressLine: null, landmark: null, phone: "+237690123434", nthOrder: 1 },
    money: { booksXaf: 13_000, deliveryFeeXaf: 1000, shopFeeXaf: 0, payoutXaf: 14_000 },
  } as unknown as Omit<SellerParcel, "timeline">;
  return { ...parcel, timeline: timelineOf(parcel as SellerParcel) };
};

type Escrow = { state: string; releasesFrom: string | null; disputeUntil: string | null; closedAt: string | null } | null;
const held = (state: string, over: Partial<NonNullable<Escrow>> = {}): Escrow => ({ state, releasesFrom: null, disputeUntil: null, closedAt: null, ...over });

let current: Order;
let escrow: { status: number; body?: { escrow: Escrow } } | "network";
const reads: string[] = [];
const reply = (status: number, body?: unknown) => ({ data: status < 300 ? body : undefined, error: status < 300 ? undefined : {}, response: new Response(null, { status }) });
const client = {
  GET: async (path: string) => {
    reads.push(path);
    if (path === "/v1/orders/{ref}") return reply(200, current);
    if (path === "/v1/seller/orders/{ref}") return reply(200, parcelOf());
    if (path !== "/v1/orders/{ref}/escrow" && path !== "/v1/seller/orders/{ref}/escrow") return reply(404);
    if (escrow === "network") throw new TypeError("fetch failed");
    return reply(escrow.status, escrow.body);
  },
};
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));

const { default: OrderPage } = await import("@/app/[locale]/(reader)/orders/[ref]/page");
const { default: ParcelPage } = await import("@/app/[locale]/(seller)/seller/orders/[ref]/page");

const line = () => document.querySelector("[data-slot=order-escrow]");
const said = () => line()?.textContent?.replace(/[\u00a0\u202f]/g, " ");
const show = (ui: ReactNode, locale: "fr" | "en") =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === "fr" ? messages : english}>
      {ui}
    </NextIntlClientProvider>,
  );
const reader = async (locale: "fr" | "en") => show(await OrderPage({ params: Promise.resolve({ ref: REF }) }), locale);
const shop = async (locale: "fr" | "en") => show(await ParcelPage({ params: Promise.resolve({ ref: REF }) }), locale);

beforeEach(() => {
  reads.length = 0;
  current = order("HANDED_OVER");
});

const AT = "2026-12-17T14:04:00.000Z";
const LATER = "2026-12-18T14:04:00.000Z";
const SCREENS: Array<[name: string, escrow: Escrow, readerFr: string, readerEn: string, shopFr: string, shopEn: string]> = [
  [
    "held before the handover",
    held("HELD"),
    "Votre paiement est gardé jusqu’à la remise.",
    "Your payment is held until the handover.",
    "Gardé par Binah Shelf jusqu’à la remise.",
    "Held by Binah Shelf until the handover.",
  ],
  [
    "held after the handover",
    held("HELD", { releasesFrom: AT, disputeUntil: AT }),
    "Votre paiement est gardé jusqu’au 17 déc. à 15 h 04. D’ici là, vous pouvez signaler un souci.",
    "Your payment is held until 17 Dec at 15:04. Until then, you can report a problem.",
    "Disponible à partir du 17 déc. à 15 h 04, sauf litige.",
    "Available from 17 Dec at 15:04, unless there is a dispute.",
  ],
  [
    "held after the handover, no report to offer (window over, or a dispute settled for good)",
    held("HELD", { releasesFrom: AT }),
    "Votre paiement est gardé jusqu’au 17 déc. à 15 h 04.",
    "Your payment is held until 17 Dec at 15:04.",
    "Disponible à partir du 17 déc. à 15 h 04, sauf litige.",
    "Available from 17 Dec at 15:04, unless there is a dispute.",
  ],
  [
    "a release later than the dispute window",
    held("HELD", { releasesFrom: LATER, disputeUntil: AT }),
    "Votre paiement est gardé jusqu’au 18 déc. à 15 h 04. Vous pouvez signaler un souci jusqu’au 17 déc. à 15 h 04.",
    "Your payment is held until 18 Dec at 15:04. You can report a problem until 17 Dec at 15:04.",
    "Disponible à partir du 18 déc. à 15 h 04, sauf litige.",
    "Available from 18 Dec at 15:04, unless there is a dispute.",
  ],
  [
    "the payout under way",
    held("RELEASING"),
    "Votre paiement est en cours de versement à la boutique.",
    "Your payment is on its way to the bookshop.",
    "En cours de versement.",
    "On its way to you.",
  ],
  ["held, no date to promise", held("HELD_STOPPED"), "Votre paiement est gardé.", "Your payment is held.", "Gardé par Binah Shelf.", "Held by Binah Shelf."],
  [
    "held with no date, the dispute window still open",
    held("HELD_STOPPED", { disputeUntil: AT }),
    "Votre paiement est gardé. Vous pouvez signaler un souci jusqu’au 17 déc. à 15 h 04.",
    "Your payment is held. You can report a problem until 17 Dec at 15:04.",
    "Gardé par Binah Shelf.",
    "Held by Binah Shelf.",
  ],
  ["dispute", held("HELD_DISPUTE"), "Votre paiement est gardé pendant le litige.", "Your payment is held during the dispute.", "Gardé pendant le litige.", "Held during the dispute."],
  [
    "refund owed",
    held("HELD_REFUND"),
    "Votre paiement est gardé : un remboursement vous est dû.",
    "Your payment is held: a refund is due to you.",
    "Gardé : un remboursement est dû au lecteur.",
    "Held: a refund is due to the reader.",
  ],
  [
    "released",
    held("RELEASED", { closedAt: AT }),
    "Paiement versé au compte de la boutique le 17 déc. 2026.",
    "Payment credited to the bookshop on 17 Dec 2026.",
    "Disponible depuis le 17 déc. 2026.",
    "Available since 17 Dec 2026.",
  ],
];

describe("the money held, as the reader's order and the shop's parcel say it (story 08-13)", () => {
  it.each(SCREENS)("%s, in French and in English", async (_name, state, readerFr, readerEn, shopFr, shopEn) => {
    escrow = { status: 200, body: { escrow: state } };
    for (const [page, locale, expected] of [
      [reader, "fr", readerFr],
      [reader, "en", readerEn],
      [shop, "fr", shopFr],
      [shop, "en", shopEn],
    ] as const) {
      const view = await page(locale);
      expect(said()).toBe(expected);
      view.unmount();
    }
  });

  it("the reader's line stands under the total, the shop's under « Pour vous »", async () => {
    escrow = { status: 200, body: { escrow: held("HELD") } };
    const first = await reader("fr");
    expect(line()?.previousElementSibling?.textContent).toContain(messages.orders.total);
    first.unmount();
    await shop("fr");
    expect(line()?.previousElementSibling?.textContent).toContain(messages.sellerParcel.money.forYou);
  });

  it.each([
    ["not followed", { status: 200, body: { escrow: null } }],
    ["refused", { status: 500 }],
    ["unreachable", "network"],
  ] as const)("%s: both pages show, without the line", async (_name, answer) => {
    escrow = answer;
    const first = await reader("fr");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(REF);
    expect(line()).toBeNull();
    first.unmount();
    await shop("fr");
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    expect(line()).toBeNull();
  });

  it("refunded (story 08-07): the reader reads it under the total; the shop's line is the parcel's refund line", async () => {
    escrow = { status: 200, body: { escrow: held("REFUNDED", { closedAt: AT }) } };
    const first = await reader("fr");
    expect(said()).toBe("Votre argent vous est rendu.");
    first.unmount();
    await shop("fr");
    expect(line()).toBeNull();
  });

  it("an order not paid asks for no escrow", async () => {
    escrow = { status: 200, body: { escrow: held("HELD") } };
    current = order("PENDING_PAYMENT");
    await reader("fr");
    expect(reads).not.toContain("/v1/orders/{ref}/escrow");
    expect(line()).toBeNull();
  });
});
