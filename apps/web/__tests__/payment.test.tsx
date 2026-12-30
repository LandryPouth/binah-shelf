import type { Order, Payment } from "@binah/openapi-client";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
import messages from "../messages/fr.json";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
  usePathname: () => "/orders",
  useSearchParams: () => new URLSearchParams(),
}));
const toast = { error: vi.fn(), info: vi.fn(), success: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { PayOrder } = await import("@/components/payments/pay-order");
const { PaymentView } = await import("@/components/payments/payment-view");
const { payingNumber } = await import("@/lib/payments");
const { CLIENT_NAMESPACES, pickMessages } = await import("@/lib/client-messages");

const REF = "BNH-1512-0001";
const order = {
  ref: REF,
  status: "PENDING_PAYMENT",
  mode: "CUSTOMER_PICKUP",
  totalXaf: 14_000,
  handover: { recipientPhone: "+237671731430" },
  store: { slug: "page-237", name: "Page 237", district: "Bastos", address: null },
  holdExpiresAt: "2026-12-15T10:15:00.000Z",
} as unknown as Order;
const payment = (over: Partial<Payment> = {}): Payment => ({ paymentId: "p1", state: "WAITING_PHONE", failure: null, operator: "MTN", msisdn: "671731430", amountXaf: 14_000, orderEnded: false, dial: null, ...over });

const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const text = (node: Element | null) => (node?.textContent ?? "").replace(/[\u00a0\u202f]/g, " ");

/** As the browser gets it: only the order pages' message groups, so a missing one shows. */
function renderPage(ui: ReactElement, locale: "fr" | "en" = "fr") {
  const onError = vi.fn();
  const all = locale === "fr" ? messages : (english as unknown as typeof messages);
  const result = render(
    <NextIntlClientProvider locale={locale} messages={pickMessages(all, CLIENT_NAMESPACES.orders)} onError={onError} timeZone="Africa/Douala">
      {ui}
    </NextIntlClientProvider>,
  );
  return { ...result, onError };
}

beforeEach(() => {
  for (const mock of [push, refresh, toast.error, fetchMock]) mock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.useRealTimers());

describe("« Payer » on an order awaiting payment (story 08-01)", () => {
  it("opens « Payer avec »: MTN chosen, Orange « bientôt », the order's number; sends no amount, then the payment's page", async () => {
    fetchMock.mockResolvedValue(json(payment(), 202));
    const { onError } = renderPage(<PayOrder order={order} />);
    const open = screen.getByRole("button", { name: /^Payer/ });
    expect(text(open)).toBe("Payer 14 000 F");
    fireEvent.click(open);
    const dialog = await screen.findByRole("dialog", { name: "Payer avec" });
    expect(within(dialog).getByRole("radio", { name: /MTN Mobile Money/ })).toBeChecked();
    expect(within(dialog).getByRole("radio", { name: /Orange Money.*bientôt/ })).toBeDisabled();
    expect(within(dialog).getByLabelText("Numéro qui paie")).toHaveValue("+237 6 71 73 14 30");
    fireEvent.click(within(dialog).getByRole("button", { name: /^Payer/ }));
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/orders/${REF}/pay`));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toBe(`/api/v1/orders/${REF}/payments`);
    expect(JSON.parse(fetchMock.mock.calls[0]![1]!.body as string)).toEqual({ operator: "MTN", msisdn: "671731430" });
    expect(onError).not.toHaveBeenCalled();
  });

  it("a number that cannot pay is said under the field, nothing sent", async () => {
    renderPage(<PayOrder order={order} />);
    fireEvent.click(screen.getByRole("button", { name: /^Payer/ }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Numéro qui paie"), { target: { value: "222 12 34 56" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /^Payer/ }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Numéro mobile camerounais attendu");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(payingNumber("6 71 73 14 30")).toBe("671731430");
  });

  it.each(["6 90 12 34 56", "655 12 34 56"])("%s, an Orange number: said under the field, nothing sent; an unknown one still goes", async (typed) => {
    fetchMock.mockResolvedValue(json(payment(), 202));
    renderPage(<PayOrder order={order} />);
    fireEvent.click(screen.getByRole("button", { name: /^Payer/ }));
    const dialog = await screen.findByRole("dialog");
    const field = within(dialog).getByLabelText("Numéro qui paie");
    fireEvent.change(field, { target: { value: typed } });
    fireEvent.click(within(dialog).getByRole("button", { name: /^Payer/ }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("C’est un numéro Orange. Orange Money arrive bientôt : payez avec un numéro MTN.");
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "620 12 34 56" } });
    expect(within(dialog).queryByRole("alert")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: /^Payer/ }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  it("an Orange number on the order is not proposed for MTN, and says so in English on /en", async () => {
    renderPage(<PayOrder order={{ ...order, handover: { recipientPhone: "+237699124021" } } as unknown as Order} />, "en");
    fireEvent.click(screen.getByRole("button", { name: /^Pay/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Paying number")).toHaveValue("");
    fireEvent.change(within(dialog).getByLabelText("Paying number"), { target: { value: "699 12 40 21" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /^Pay/ }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("This is an Orange number. Orange Money is coming soon: pay with an MTN number.");
  });

  it.each([
    ["an Orange number the API knew first", json({ error: { code: "PAYMENT_OPERATOR_UNAVAILABLE", message: "x" } }, 422), "Orange Money arrive bientôt : payez avec un numéro MTN.", true],
    ["no longer payable", json({ error: { code: "ORDER_NOT_PAYABLE", message: "x" } }, 409), "Cette commande ne peut plus être payée.", true],
    ["too many tries", json({ error: { code: "RATE_LIMITED", message: "x" } }, 429), messages.states.rateLimited, false],
    ["too many requests to this number", json({ error: { code: "RATE_LIMITED", message: "x", details: { limit: "payingNumber" } } }, 429), "Trop de demandes de paiement pour ce numéro. Payez avec un autre numéro, ou repassez commande plus tard.", false],
    ["the shop suspended meanwhile", json({ error: { code: "ORDER_SHOP_UNAVAILABLE", message: "x" } }, 409), "Cette boutique ne prend plus de commandes : vous ne pouvez pas payer celle-ci. Vous pouvez l’annuler.", true],
    ["cancelled or paid meanwhile", json({ error: { code: "ORDER_PAYMENT_UNDER_WAY", message: "x" } }, 409), messages.orders.refused.ORDER_PAYMENT_UNDER_WAY, true],
    ["too little of the hold left", json({ error: { code: "PAYMENT_TOO_LATE", message: "x" } }, 409), messages.orders.refused.PAYMENT_TOO_LATE, true],
  ])("%s: said, and the page never claims a payment", async (_case, answer, said, refreshed) => {
    fetchMock.mockResolvedValue(answer);
    renderPage(<PayOrder order={order} />);
    fireEvent.click(screen.getByRole("button", { name: /^Payer/ }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /^Payer/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(said));
    expect(push).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledTimes(refreshed ? 1 : 0);
  });

  const none = () => json({ error: { code: "PAYMENT_NOT_FOUND", message: "x" } }, 404);
  const pressPay = async (over: Partial<Parameters<typeof PayOrder>[0]> = {}) => {
    renderPage(<PayOrder order={order} {...over} />);
    fireEvent.click(screen.getByRole("button", { name: /^Payer/ }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /^Payer/ }));
  };
  const lost: [string, () => Promise<Response>][] = [
    ["a 500", async () => json({}, 500)],
    ["the proxy giving up", async () => new Response("Internal Server Error", { status: 500 })],
    ["the network cut", async () => Promise.reject(new TypeError("Failed to fetch"))],
  ];

  it.each(lost)("%s on « Payer » while the phone was asked: the payment is followed, no failure said", async (_case, answer) => {
    fetchMock.mockImplementationOnce(answer).mockResolvedValueOnce(json(payment()));
    await pressPay();
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/orders/${REF}/pay`));
    expect(fetchMock.mock.calls[1]![0]).toBe(`/api/v1/orders/${REF}/payments/current`);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it.each(lost)("%s and no payment to read: it says the answer is missing and to look at the phone, never that nothing was asked", async (_case, answer) => {
    fetchMock.mockImplementationOnce(answer).mockImplementation(async () => none());
    await pressPay();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.orders.payment.unsure));
    expect(messages.orders.payment.unsure).toMatch(/Regardez votre téléphone/);
    expect(push).not.toHaveBeenCalled();
  });

  it("a retry whose answer is lost does not take the refusal before it for its own", async () => {
    const refused = payment({ state: "FAILED", failure: "REFUSED" });
    fetchMock.mockImplementationOnce(async () => json({}, 500)).mockImplementation(async () => json(refused));
    await pressPay({ payment: refused });
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.orders.payment.unsure));
    expect(push).not.toHaveBeenCalled();
  });

  it("a payment under way is followed, never asked again", () => {
    for (const state of ["WAITING_PHONE", "CHECKING"] as const) {
      const { unmount } = renderPage(<PayOrder order={order} payment={payment({ state })} />);
      expect(screen.getByRole("link", { name: "Suivre le paiement" })).toHaveAttribute("href", expect.stringContaining(`/orders/${REF}/pay`));
      expect(screen.queryByRole("button")).toBeNull();
      unmount();
    }
  });
});

describe("the payment's page (story 08-01, boards Paiement)", () => {
  it("waits with the amount and the number, reads every 3 s, and says « C’est payé » only when the API does", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T10:02:19.000Z") });
    fetchMock.mockResolvedValueOnce(json(payment())).mockResolvedValueOnce(json(payment({ state: "PAID" })));
    const { onError, container } = renderPage(<PaymentView order={order} payment={payment()} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Confirmez sur votre téléphone.");
    expect(text(container)).toContain("MTN Mobile Money vous envoie une demande de 14 000 F au +237 6 71 73 14 30");
    expect(screen.getByRole("timer")).toHaveTextContent("12:41");
    expect(screen.getByRole("timer")).toHaveAccessibleName("12 minutes et 41 secondes restantes");
    expect(fetchMock).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(3_000));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toBe(`/api/v1/orders/${REF}/payments/current`);
    expect(container.querySelector("[data-slot=payment]")).toHaveAttribute("data-state", "WAITING_PHONE");
    await act(() => vi.advanceTimersByTimeAsync(3_000));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("C’est payé.Page 237 prépare vos livres.");
    expect(screen.getByRole("link", { name: "Suivre ma commande" })).toHaveAttribute("href", expect.stringContaining(`/orders/${REF}`));
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(onError).not.toHaveBeenCalled();
  });

  it("after 3 minutes without an answer: « Vérification en cours », no « Payer » nor « Réessayer »; « Vérifier maintenant » reads again", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T10:00:00.000Z") });
    fetchMock.mockImplementation(async () => json(payment()));
    renderPage(<PaymentView order={order} payment={payment()} />);
    await act(() => vi.advanceTimersByTimeAsync(3 * 60_000 + 3_000));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Vérification en cours.");
    expect(screen.queryByRole("button", { name: /Payer|Réessayer/ })).toBeNull();
    // When the order ends unless the payment is confirmed (Douala's time), and no answer promised.
    expect(screen.getByText(/S’il n’est pas confirmé avant 11\sh\s15, votre commande se termine d’elle-même/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/dès que/);
    const reads = fetchMock.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(fetchMock).toHaveBeenCalledTimes(reads);
    fetchMock.mockImplementation(async () => json(payment({ state: "PAID" })));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Vérifier maintenant" })));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("C’est payé.");
  });

  it("a timed-out payment (the API says CHECKING) reads « Vérification en cours » at once and asks nothing", () => {
    renderPage(<PaymentView order={order} payment={payment({ state: "CHECKING" })} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Vérification en cours.");
    expect(screen.getByText(/Ne payez pas une seconde fois/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Payer|Réessayer/ })).toBeNull();
  });

  it.each([
    ["a 500", async () => json({}, 500)],
    ["the network cut", async () => Promise.reject(new TypeError("Failed to fetch"))],
  ] as [string, () => Promise<Response>][])("« Vérifier maintenant » that fails (%s) says so and changes nothing", async (_case, answer) => {
    fetchMock.mockImplementation(answer);
    renderPage(<PaymentView order={order} payment={payment({ state: "CHECKING" })} />);
    fireEvent.click(screen.getByRole("button", { name: "Vérifier maintenant" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Nous n’arrivons pas à vérifier le paiement pour le moment. Réessayez dans un instant."));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Vérification en cours.");
  });

  it("refused on the phone: why, and « Réessayer » asks again then waits", async () => {
    fetchMock.mockResolvedValue(json(payment(), 202));
    renderPage(<PaymentView order={order} payment={payment({ state: "FAILED", failure: "REFUSED" })} />);
    expect(screen.getByText(/refusée ou annulée sur le téléphone/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /^Payer/ }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Confirmez sur votre téléphone."));
    expect(push).not.toHaveBeenCalled();
  });

  it("a failed payment of an order that ended offers no retry", () => {
    renderPage(<PaymentView order={{ ...order, status: "PAYMENT_EXPIRED" }} payment={payment({ state: "FAILED", failure: "UNAVAILABLE" })} />);
    expect(screen.queryByRole("button", { name: "Réessayer" })).toBeNull();
    expect(screen.getByRole("link", { name: "Voir la commande" })).toBeInTheDocument();
  });

  it("money received for an order that ended: said received and owed back, no date promised, no « Payer »", () => {
    const { container } = renderPage(<PaymentView order={{ ...order, status: "PAYMENT_EXPIRED" }} payment={payment({ state: "REFUND_DUE", orderEnded: true })} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Paiement reçu, à vous rembourser.");
    expect(text(container)).toContain("Nous avons reçu vos 14 000 F, mais cette commande ne pouvait plus être payée.");
    expect(text(container)).toContain("Ne payez pas de nouveau.");
    expect(text(container)).not.toMatch(/Vérification|jours|heures|sous \d/);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("link", { name: "Voir la commande" })).toBeInTheDocument();
  });

  it("an order that ended while the phone may still ring: do not confirm any more, nor pay again", () => {
    renderPage(<PaymentView order={{ ...order, status: "CANCELLED" }} payment={payment({ state: "CHECKING", orderEnded: true })} />);
    expect(screen.getByText(/Ne validez plus la demande sur votre téléphone et ne payez pas de nouveau/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Payer|Réessayer/ })).toBeNull();
  });

  it("the order ended after the page was read: the payment says so, no « Réessayer »", () => {
    renderPage(<PaymentView order={order} payment={payment({ state: "FAILED", failure: "REFUSED", orderEnded: true })} />);
    expect(screen.queryByRole("button", { name: "Réessayer" })).toBeNull();
  });

  it("every state speaks English on /en, no message missing", () => {
    const states: Partial<Payment>[] = [...(["WAITING_PHONE", "PAID", "FAILED", "CHECKING", "REFUND_DUE"] as const).map((state) => ({ state })), { state: "CHECKING", orderEnded: true }];
    for (const over of states) {
      const { onError, unmount, container } = renderPage(<PaymentView order={order} payment={payment(over)} />, "en");
      expect(onError).not.toHaveBeenCalled();
      expect(text(container)).not.toMatch(/votre|paiement/i);
      unmount();
    }
  });
});
