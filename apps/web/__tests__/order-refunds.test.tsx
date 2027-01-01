import type { Order, Payment, SellerParcel } from "@binah/openapi-client";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OrderView } from "@/components/cart/order-view";
import { DisputeThread } from "@/components/disputes/dispute-thread";
import { ParcelView } from "@/components/seller/parcel/parcel-view";
import type { OrderRefund } from "@/lib/refunds";
import english from "../messages/en.json";
import messages from "../messages/fr.json";
import { timelineOf } from "./order-timeline-fixture";

/** Story 08-07: the reader's order, the shop's parcel and the dispute say what is given back, and where it stands. */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/orders/BNH-0101-0001",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/i18n/navigation", async () => {
  const actual = await vi.importActual<typeof import("@/i18n/navigation")>("@/i18n/navigation");
  return { ...actual, useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }) };
});
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const AT = "2027-01-01T12:00:00.000Z";
const order = (status: Order["status"]) =>
  ({
    ref: "BNH-0101-0001",
    status,
    mode: "CUSTOMER_PICKUP",
    timeline: { steps: [], end: status === "PAYMENT_EXPIRED" ? { status, at: null } : null, moments: [] },
    store: { slug: "page-237", name: "Page 237", district: "Bastos", address: "Rue 1.839" },
    items: [],
    booksXaf: 13_000,
    deliveryFeeXaf: 1_000,
    serviceFeeXaf: 1_690,
    totalXaf: 15_690,
    holdExpiresAt: AT,
    createdAt: AT,
    handedOverAt: null,
    handover: null,
  }) as unknown as Order;
const parcel = (status: SellerParcel["status"]): SellerParcel => {
  const row = {
    ref: "BNH-0101-0001",
    status,
    mode: "CUSTOMER_PICKUP",
    shopName: "Page 237",
    itemCount: 0,
    handoverLabel: "Demain",
    delay: "NEXT_DAY",
    pickupWindow: null,
    pickupAddress: "Rue 1.839",
    paidAt: AT,
    acceptBy: AT,
    acceptedAt: AT,
    readyAt: AT,
    handedOverAt: status === "HANDED_OVER" ? AT : null,
    handedOverByAdmin: false,
    handoverBlocked: false,
    items: [],
    buyer: { name: "Aïcha N.", district: "Bastos", addressLine: null, landmark: null, phone: null, nthOrder: 1 },
    money: { booksXaf: 13_000, deliveryFeeXaf: 1_000, shopFeeXaf: 0, payoutXaf: 14_000 },
  } as unknown as SellerParcel;
  return { ...row, timeline: timelineOf(row) };
};
const refund = (over: Partial<OrderRefund> = {}): OrderRefund => ({ amountXaf: 4_520, books: ["Ville cruelle"], whole: false, cause: "DISPUTE_AGREED", state: "IN_PROGRESS", at: AT, ...over });
const payment: Payment = { paymentId: "p1", state: "REFUND_DUE", failure: null, operator: "MTN", msisdn: "671731430", amountXaf: 15_690, orderEnded: true, dial: null, duplicate: null };

const plain = (text: string | null | undefined) => (text ?? "").replace(/[\u00a0\u202f]/g, " ");
const within = (ui: ReactNode, locale: "fr" | "en" = "fr") =>
  render(
    <NextIntlClientProvider locale={locale} timeZone="Africa/Douala" messages={locale === "fr" ? messages : english}>
      {ui}
    </NextIntlClientProvider>,
  );
const slot = (name: string) => plain(document.querySelector(`[data-slot=${name}]`)?.textContent);
const BACK = messages.orders.backToCart.action;

beforeEach(() => void (document.body.innerHTML = ""));

describe("the reader's order (story 08-07)", () => {
  it.each([
    ["whole, in progress", refund({ amountXaf: 15_690, whole: true }), "Remboursement de 15 690 F en cours.", "Refund of 15,690 FCFA in progress."],
    ["partial, in progress", refund(), "Remboursement de 4 520 F en cours, pour Ville cruelle.", "Refund of 4,520 FCFA in progress, for Ville cruelle."],
    ["refunded", refund({ state: "REFUNDED" }), "4 520 F remboursés le 1 janv. 2027, sur le numéro qui a payé.", "4,520 FCFA refunded on 1 Jan 2027, to the number that paid."],
    ["late, in progress", refund({ cause: "LATE_PAYMENT", books: [], amountXaf: 15_690, whole: true }), "Paiement reçu après expiration. Remboursement de 15 690 F en cours.", "Payment received after it expired. Refund of 15,690 FCFA in progress."],
    ["late, refunded", refund({ cause: "LATE_PAYMENT", books: [], state: "REFUNDED" }), "Paiement reçu après expiration, remboursé le 1 janv. 2027 : 4 520 F.", "Payment received after it expired, refunded on 1 Jan 2027: 4,520 FCFA."],
    ["paid twice", refund({ cause: "DOUBLE_PAYMENT", books: [] }), "Cette commande était déjà payée. Remboursement de 4 520 F en cours.", "This order was already paid. Refund of 4,520 FCFA in progress."],
    ["suspended shop, refunded", refund({ cause: "SHOP_SUSPENDED_PAID", books: [], state: "REFUNDED" }), "La boutique n’est plus ouverte : 4 520 F remboursés le 1 janv. 2027.", "The shop is no longer open: 4,520 FCFA refunded on 1 Jan 2027."],
  ])("%s, in French and in English", (_name, one, fr, en) => {
    const first = within(<OrderView order={order("PAID")} readerName="Aïcha" refunds={[one]} />);
    expect(slot("order-refunds")).toBe(fr);
    first.unmount();
    within(<OrderView order={order("PAID")} readerName="Aïcha" refunds={[one]} />, "en");
    expect(slot("order-refunds")).toBe(en);
  });

  it("money received and not yet given back: its refund in place of the notice, no books back in the cart; once refunded, they are", () => {
    const first = within(<OrderView order={order("PAYMENT_EXPIRED")} readerName="Aïcha" payment={payment} refunds={[refund({ cause: "LATE_PAYMENT", books: [] })]} />);
    expect(document.querySelector("[data-slot=order-payment]")).toBeNull();
    expect(screen.queryByRole("button", { name: BACK })).toBeNull();
    first.unmount();
    within(<OrderView order={order("PAYMENT_EXPIRED")} readerName="Aïcha" payment={payment} refunds={[refund({ cause: "LATE_PAYMENT", books: [], state: "REFUNDED" })]} />);
    expect(screen.getByRole("button", { name: BACK })).toBeTruthy();
  });

  it.each([
    ["in progress", "IN_PROGRESS"],
    ["refunded", "REFUNDED"],
  ] as const)("an order still awaiting payment whose money is given back (%s): nothing to follow, nothing held for it", (_name, state) => {
    within(<OrderView order={order("PENDING_PAYMENT")} readerName="Aïcha" payment={{ ...payment, orderEnded: false }} refunds={[refund({ cause: "SHOP_SUSPENDED_PAID", books: [], state })]} />);
    expect(screen.queryByRole("link", { name: messages.orders.payment.follow })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Payer/ })).toBeNull();
    expect(document.querySelector("[data-slot=order-hold]")).toBeNull();
  });
});

describe("the shop's parcel (story 08-07)", () => {
  const money = () => plain(document.querySelector("#parcel-money")?.closest("section")?.textContent);

  it("partial: « Pour vous » is what is left, the difference and the books said", () => {
    within(<ParcelView parcel={parcel("HANDED_OVER")} refunds={{ refunds: [refund()], shopReceivesXaf: 10_000 }} />);
    expect(money()).toContain("Remboursé au lecteur− 4 000 F");
    expect(money()).toContain("Pour vous, après la remise10 000 F");
    expect(slot("parcel-refund")).toBe("Ville cruelle : remboursé au lecteur. Vous recevez 10 000 F pour le reste.");
  });

  it.each([
    ["READY_FOR_HANDOVER", "Commande remboursée au lecteur : ne remettez pas ce colis."],
    ["HANDED_OVER", "Commande remboursée au lecteur. Vous ne recevez rien pour elle."],
  ] as const)("whole, %s", (status, said) => {
    within(<ParcelView parcel={parcel(status)} readOnly refunds={{ refunds: [refund({ amountXaf: 15_690, whole: true })], shopReceivesXaf: 0 }} />);
    expect(money()).toContain("Pour vous, après la remise0 F");
    expect(slot("parcel-refund")).toBe(said);
  });
});

describe("a ready order refunded whole (story 08-07)", () => {
  const HAND_OVER = messages.sellerParcel.handover.open;
  const ready = { ...order("READY_FOR_HANDOVER"), handoverCode: "4821", handoverBlocked: false, handoverCodeRenewalsLeft: 3 } as Order;
  const back = refund({ amountXaf: 15_690, whole: true });
  const code = () => document.querySelector("[data-slot=handover-code]");

  it("the shop cannot hand it over: the warning in place of « Remettre le colis »", () => {
    within(<ParcelView parcel={parcel("READY_FOR_HANDOVER")} refunds={{ refunds: [back], shopReceivesXaf: 0 }} />);
    expect(screen.queryByRole("button", { name: HAND_OVER })).toBeNull();
    expect(screen.queryByText(messages.sellerParcel.isReady.title)).toBeNull();
    expect(slot("parcel-refunded-whole")).toBe("Commande remboursée au lecteur : ne remettez pas ce colis.");
  });

  it("partly refunded, the shop still hands it over", () => {
    within(<ParcelView parcel={parcel("READY_FOR_HANDOVER")} refunds={{ refunds: [refund()], shopReceivesXaf: 10_000 }} />);
    expect(screen.getByRole("button", { name: HAND_OVER })).toBeTruthy();
    expect(document.querySelector("[data-slot=parcel-refunded-whole]")).toBeNull();
  });

  it.each(["IN_PROGRESS", "REFUNDED"] as const)("the reader reads no code (%s)", (state) => {
    within(<OrderView order={ready} readerName="Aïcha" refunds={[{ ...back, state }]} />);
    expect(code()).toBeNull();
  });

  it.each([
    ["partly refunded", refund()],
    ["a second payment given back, not the order's money", refund({ cause: "DOUBLE_PAYMENT", books: [], amountXaf: 15_690, whole: true })],
  ])("%s: the reader keeps the code", (_name, one) => {
    within(<OrderView order={ready} readerName="Aïcha" refunds={[one]} />);
    expect(code()).toBeTruthy();
  });
});

describe("the dispute's thread (story 08-07)", () => {
  const dispute: Parameters<typeof DisputeThread>[0]["dispute"] = { entries: [], outcome: "REFUND_ITEMS", reason: "MISSING_BOOK", status: "RESOLVED", decisionReason: null };

  it.each([
    ["not written yet", [], "Le remboursement part dans les minutes qui viennent."],
    ["in progress", [refund()], "Remboursement de 4 520 F en cours."],
    ["refunded", [refund({ state: "REFUNDED" })], "4 520 F remboursés au lecteur le 1 janv. 2027."],
    ["another payment given back is not the dispute's", [refund({ cause: "DOUBLE_PAYMENT" })], "Le remboursement part dans les minutes qui viennent."],
  ])("%s", (_name, refunds, said) => {
    within(<DisputeThread dispute={dispute} items={[]} storeName="Page 237" refunds={refunds} />);
    expect(slot("dispute-refund")).toBe(said);
  });

  it("without a refund outcome, nothing", () => {
    within(<DisputeThread dispute={{ ...dispute, outcome: "NO_REFUND" }} items={[]} storeName="Page 237" />);
    expect(document.querySelector("[data-slot=dispute-refund]")).toBeNull();
  });
});
