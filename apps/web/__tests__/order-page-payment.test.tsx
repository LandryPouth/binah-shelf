import type { Order, Payment } from "@binah/openapi-client";
import { screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

/** Story 08-01: `/orders/BNH-…` says where the money stands, the order ended or not. */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/orders/BNH-1512-0001",
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error("notFound");
  },
}));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/lib/session", () => ({ requireSession: async () => ({ user: { name: "Aïcha N." } }) }));

const REF = "BNH-1512-0001";
const PAYMENTS = "/v1/orders/{ref}/payments/current";
const order = (status: Order["status"]) =>
  ({
    ref: REF,
    status,
    mode: "CUSTOMER_PICKUP",
    timeline: { steps: [], end: null, moments: [] },
    store: { slug: "page-237", name: "Page 237", district: "Bastos", address: "Rue 1.839" },
    items: [],
    booksXaf: 14_000,
    deliveryFeeXaf: 0,
    totalXaf: 14_000,
    holdExpiresAt: "2026-12-15T10:15:00.000Z",
    createdAt: "2026-12-15T10:00:00.000Z",
    handover: null,
  }) as unknown as Order;
const payment = (state: Payment["state"], orderEnded: boolean): Payment => ({ paymentId: "p1", state, failure: state === "FAILED" ? "REFUSED" : null, operator: "MTN", msisdn: "671731430", amountXaf: 14_000, orderEnded });

let current: Order;
let paid: { status: number; body?: Payment } | "network";
const reads: string[] = [];
const reply = (status: number, body?: unknown) => ({ data: status < 300 ? body : undefined, error: status < 300 ? undefined : {}, response: new Response(null, { status }) });
const client = {
  GET: async (path: string) => {
    reads.push(path);
    if (path === "/v1/orders/{ref}") return reply(200, current);
    if (path !== PAYMENTS) return reply(404);
    if (paid === "network") throw new TypeError("fetch failed");
    return reply(paid.status, paid.body);
  },
};
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));

const { default: OrderPage } = await import("@/app/[locale]/(reader)/orders/[ref]/page");
const show = async (status: Order["status"], answer: typeof paid) => {
  current = order(status);
  paid = answer;
  renderWithIntl(await OrderPage({ params: Promise.resolve({ ref: REF }) }));
  return (document.querySelector("[data-slot=order-payment]")?.textContent ?? "").replace(/[\u00a0\u202f]/g, " ");
};
const button = (name: RegExp | string) => screen.queryByRole("button", { name });
const follow = () => screen.queryByRole("link", { name: "Suivre le paiement" });
const BACK = messages.orders.backToCart.action;
const CANCEL = messages.orders.cancel.action;

beforeEach(() => void (reads.length = 0));

describe("the order's page and its payment (story 08-01)", () => {
  it.each(["PAYMENT_EXPIRED", "CANCELLED"] as const)("%s, money received: said received and owed back, no books back in the cart", async (status) => {
    const said = await show(status, { status: 200, body: payment("REFUND_DUE", true) });
    expect(said).toContain("Nous avons reçu vos 14 000 F, mais cette commande ne pouvait plus être payée.");
    expect(follow()).toHaveAttribute("href", expect.stringContaining(`/orders/${REF}/pay`));
    expect(button(BACK)).toBeNull();
    expect(document.body.textContent).not.toContain("Paiement non reçu");
  });

  it.each(["PAYMENT_EXPIRED", "CANCELLED"] as const)("%s, payment still unknown: do not confirm nor pay again, no books back in the cart", async (status) => {
    expect(await show(status, { status: 200, body: payment("CHECKING", true) })).toContain("ne payez pas de nouveau");
    expect(follow()).not.toBeNull();
    expect(button(BACK)).toBeNull();
  });

  it.each([
    ["refused", { status: 200, body: payment("FAILED", true) }],
    ["never asked", { status: 404 }],
  ])("ended with a payment %s: nothing said of money, « Remettre dans le panier »", async (_case, answer) => {
    expect(await show("PAYMENT_EXPIRED", answer)).toBe("");
    expect(follow()).toBeNull();
    expect(button(BACK)).not.toBeNull();
  });

  it("awaiting payment with one under way: followed, no cancel and no second « Payer »", async () => {
    expect(await show("PENDING_PAYMENT", { status: 200, body: payment("WAITING_PHONE", false) })).toContain("Un paiement est en cours");
    expect(follow()).not.toBeNull();
    expect(button(CANCEL)).toBeNull();
    expect(button(/^Payer/)).toBeNull();
  });

  it("awaiting payment, none under way: « Payer » and the cancel", async () => {
    expect(await show("PENDING_PAYMENT", { status: 404 })).toBe("");
    expect(button(/^Payer/)).not.toBeNull();
    expect(button(CANCEL)).not.toBeNull();
  });

  it.each([
    ["a 500", { status: 500 }],
    ["the network", "network" as const],
  ])("a payment that cannot be read (%s) still shows the order, and says so", async (_case, answer) => {
    expect(await show("PAYMENT_EXPIRED", answer)).toContain("Nous n’arrivons pas à lire le paiement");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(REF);
    expect(button(BACK)).toBeNull();
  });

  it("a paid order reads no payment", async () => {
    await show("PREPARING" as Order["status"], { status: 500 });
    expect(reads).not.toContain(PAYMENTS);
  });
});
