import type { Order, Payment } from "@binah/openapi-client";
import { screen } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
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
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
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
    timeline: { steps: [], end: status === "PAYMENT_EXPIRED" ? { status, at: null } : null, moments: [] },
    store: { slug: "page-237", name: "Page 237", district: "Bastos", address: "Rue 1.839" },
    items: [],
    booksXaf: 14_000,
    deliveryFeeXaf: 0,
    serviceFeeXaf: 0,
    totalXaf: 14_000,
    holdExpiresAt: "2026-12-15T10:15:00.000Z",
    createdAt: "2026-12-15T10:00:00.000Z",
    handover: null,
  }) as unknown as Order;
const payment = (state: Payment["state"], orderEnded: boolean): Payment => ({ paymentId: "p1", state, failure: state === "FAILED" ? "REFUSED" : null, operator: "MTN", msisdn: "671731430", amountXaf: 14_000, orderEnded, dial: null, duplicate: null });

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

const { default: PayPage } = await import("@/app/[locale]/(reader)/orders/[ref]/pay/page");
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

  // Review 3: neither the pill nor the timeline says « not paid » above money received, checked or not read.
  it.each([
    ["received", { status: 200, body: payment("REFUND_DUE", true) }, "Paiement reçu"],
    ["being checked", { status: 200, body: payment("CHECKING", true) }, "Vérification en cours"],
    ["not read", { status: 500 }, "Réservation terminée · livres remis en rayon"],
    ["refused", { status: 200, body: payment("FAILED", true) }, "Réservation terminée · livres remis en rayon"],
  ] as const)("PAYMENT_EXPIRED, payment %s: the status follows the payment", async (_case, answer, label) => {
    await show("PAYMENT_EXPIRED", answer);
    expect(document.querySelector("[data-slot=order-status]")).toHaveTextContent(label);
    expect(document.querySelector("[data-slot=order-timeline]")).toHaveTextContent("Réservation terminée : livres remis en rayon");
    expect(document.body.textContent).not.toMatch(/Non payée/);
  });

  it("the reservation over before the sweep, payment being checked: neither held nor awaiting payment", async () => {
    await show("PENDING_PAYMENT", { status: 200, body: payment("CHECKING", true) });
    expect(document.querySelector("[data-slot=order-status]")).toHaveTextContent("Vérification en cours");
    expect(document.querySelector("[data-slot=order-hold]")).toBeNull();
  });

  it("a cancelled order still reads cancelled, its money said below", async () => {
    await show("CANCELLED", { status: 200, body: payment("CHECKING", true) });
    expect(document.querySelector("[data-slot=order-status]")).toHaveTextContent(messages.orders.statuses.CANCELLED);
  });

  it.each(["PAYMENT_EXPIRED", "CANCELLED"] as const)("%s, payment still unknown: do not confirm nor pay again, no books back in the cart", async (status) => {
    const said = await show(status, { status: 200, body: payment("CHECKING", true) });
    expect(said).toContain("Ne payez pas de nouveau");
    // Story 08-02, criterion 6: what to do for someone who never gave their PIN.
    expect(said).toContain("Sinon, rien n’a été débité : vous pouvez commander de nouveau ces livres.");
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
    const said = await show("PENDING_PAYMENT", { status: 200, body: payment("WAITING_PHONE", false) });
    expect(said).toContain("Un paiement est en cours");
    expect(said).toContain("S’il est refusé, vous pourrez réessayer avant la fin de la réservation, avec un autre numéro, ou avec le même quelques minutes plus tard.");
    // The cancel stays refused while nobody knows: none is promised.
    expect(said).toContain("S’il n’est pas confirmé avant la fin de la réservation, la commande se termine d’elle-même.");
    expect(said).not.toMatch(/annuler/);
    expect(follow()).not.toBeNull();
    expect(button(CANCEL)).toBeNull();
    expect(button(/^Payer/)).toBeNull();
  });

  it("still awaiting payment, money received that could not pay it: said received, never « En attente de paiement » nor held", async () => {
    expect(await show("PENDING_PAYMENT", { status: 200, body: payment("REFUND_DUE", true) })).toContain("Cette somme est à vous rembourser.");
    expect(document.querySelector("[data-slot=order-status]")).toHaveTextContent("Paiement reçu");
    expect(document.body.textContent).not.toContain("En attente de paiement");
    expect(document.querySelector("[data-slot=order-hold]")).toBeNull();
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

  it("awaiting payment with one that cannot be read: « reload before paying », and no « Payer »", async () => {
    expect(await show("PENDING_PAYMENT", { status: 500 })).toContain("Rechargez la page avant de payer");
    expect(button(/^Payer/)).toBeNull();
  });

  it("a paid order reads no payment", async () => {
    await show("PAID", { status: 500 });
    expect(reads).not.toContain(PAYMENTS);
  });
});

describe("the payment's page once the order moved on (story 08-01, review 2)", () => {
  const open = (status: Order["status"], state: Payment["state"]) => {
    current = order(status);
    paid = { status: 200, body: payment(state, false) };
    return PayPage({ params: Promise.resolve({ ref: REF, locale: "fr" }) });
  };

  it.each(["READY_FOR_HANDOVER", "HANDED_OVER", "CANCELLED"] as const)("%s: « prépare vos livres » is over, back to the order", async (status) => {
    await expect(open(status, "PAID")).rejects.toThrow(new RegExp(`^redirect .*/orders/${REF}$`));
  });

  it("paid or being prepared: « C’est payé »; money owed back is said whatever the order became", async () => {
    for (const status of ["PENDING_PAYMENT", "PAID", "ACCEPTED"] as const) await expect(open(status, "PAID")).resolves.toBeTruthy();
    for (const status of ["CANCELLED", "HANDED_OVER"] as const) await expect(open(status, "REFUND_DUE")).resolves.toBeTruthy();
  });

  // Story 08-02: an Orange payment under way.
  const CODE = "#150*47*000000#";
  const orange = (): Payment => ({ ...payment("WAITING_PHONE", false), operator: "ORANGE", msisdn: "690000000", dial: { step: "OPEN", code: CODE, secondsLeft: 137 } });

  it.each([
    ["the payment’s page", PayPage],
    ["the order’s page", OrderPage],
  ])("%s: the code and its time are in nothing the server passes down", async (_page, Page) => {
    current = order("PENDING_PAYMENT");
    paid = { status: 200, body: orange() };
    const tree = JSON.stringify(await Page({ params: Promise.resolve({ ref: REF, locale: "fr" }) }));
    expect(tree).toContain('"msisdn":"690000000"');
    expect(tree).not.toContain(CODE);
    expect(tree).not.toContain("137");
    if (Page === OrderPage) expect(tree).toContain('"dial":null');
  });

  it("Orange under way: a code may be waiting on the payment page", async () => {
    const said = await show("PENDING_PAYMENT", { status: 200, body: orange() });
    expect(said).toContain("Un code à composer vous attend peut-être : touchez « Suivre le paiement ».");
    expect(said).not.toContain("ne payez pas de nouveau");
    // The code may already be typed: the notice covers that reader too, in both languages.
    expect(said).toContain("Vous avez déjà entré votre code secret ? Ne payez pas de nouveau.");
    expect(english.orders.payment.notice.underWayOrange).toContain("Already entered your secret code? Do not pay again.");
    expect(follow()).not.toBeNull();
  });
});

describe("what the order’s page holds of a payment (story 08-11)", () => {
  it("no second of a wait: what a server renders is kept with the page", async () => {
    current = order("PENDING_PAYMENT");
    paid = { status: 200, body: { ...payment("FAILED", false), failure: "DUPLICATE", duplicate: { step: "WAIT", secondsLeft: 221, holdSecondsLeft: 800, askSecondsLeft: 680, orangeSecondsLeft: 560, canPayOther: true, other: null } } };
    const page = (await OrderPage({ params: Promise.resolve({ ref: REF }) })) as ReactElement<{ children: ReactElement<{ payment: Payment }> }>;
    expect(page.props.children.props.payment.duplicate).toEqual({ step: "WAIT", secondsLeft: null, holdSecondsLeft: null, askSecondsLeft: null, orangeSecondsLeft: null, canPayOther: true, other: null });
  });
});
