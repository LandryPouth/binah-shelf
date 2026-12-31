import type { Order, Payment } from "@binah/openapi-client";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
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
const { withoutCode } = await import("@/lib/payments");
const { CLIENT_NAMESPACES, pickMessages } = await import("@/lib/client-messages");

const REF = "BNH-1512-0001";
const OTHER = "BNH-1512-0002";
const order = {
  ref: REF,
  status: "PENDING_PAYMENT",
  mode: "CUSTOMER_PICKUP",
  totalXaf: 14_000,
  handover: { recipientPhone: "+237671731430" },
  store: { slug: "page-237", name: "Page 237", district: "Bastos", address: null },
  holdExpiresAt: "2026-12-15T10:15:00.000Z",
} as unknown as Order;
type Duplicate = NonNullable<Payment["duplicate"]>;
type Other = NonNullable<Duplicate["other"]>;
const duplicate = (over: Partial<Duplicate> = {}): Duplicate => ({ step: "WAIT", secondsLeft: 300, holdSecondsLeft: null, askSecondsLeft: null, orangeSecondsLeft: null, canPayOther: true, other: null, ...over });
const payment = (over: Partial<Payment> = {}): Payment => ({ paymentId: "p1", state: "FAILED", failure: "DUPLICATE", operator: "MTN", msisdn: "671731430", amountXaf: 14_000, orderEnded: false, dial: null, duplicate: duplicate(), ...over });
const ready = (over: Partial<Duplicate> = {}, more: Partial<Payment> = {}) => payment({ duplicate: duplicate({ step: "READY", secondsLeft: null, ...over }), ...more });
const waiting = () => payment({ state: "WAITING_PHONE", failure: null, duplicate: null });
const open: Other = { orderRef: OTHER, state: "OPEN" };
const received: Other = { orderRef: OTHER, state: "RECEIVED" };

const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const conflict = (code: "PAYMENT_DUPLICATE_WAIT" | "PAYMENT_DUPLICATE_CONFIRM", here: boolean, other: Other | null = null, secondsLeft: number | null = code === "PAYMENT_DUPLICATE_WAIT" ? 300 : null, payableAfterWait: boolean | undefined = code === "PAYMENT_DUPLICATE_WAIT" ? true : undefined) =>
  json({ error: { code, message: "x", details: { here, secondsLeft, other, payableAfterWait } } }, 409);
const text = (node: Element | null) => (node?.textContent ?? "").replace(/[\u00a0\u202f]/g, " ");
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const tap = (element: HTMLElement) => act(async () => void fireEvent.click(element));
/** A moment for what follows an overlay's close (the sheet opening, the focus). */
const closed = () => wait(1_000);
/** jsdom ends no animation: a closed drawer stays in the page, marked closed. */
const openDialogs = () => screen.queryAllByRole("dialog").filter((dialog) => dialog.getAttribute("data-state") !== "closed");
const openAlerts = () => screen.queryAllByRole("alertdialog").filter((dialog) => dialog.getAttribute("data-state") !== "closed");
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const noButton = (name: string | RegExp) => expect(screen.queryByRole("button", { name })).toBeNull();
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([, init]) => JSON.parse(init!.body as string) as Record<string, unknown>);
const reads = () => fetchMock.mock.calls.filter(([, init]) => init?.method !== "POST").length;

/** `current` answers these, the last one for ever; « Payer » answers `post`. */
function api(read: Payment | (() => Response), post: () => Response | Promise<Response> = () => json(waiting(), 202)) {
  let now = read;
  fetchMock.mockImplementation(async (_url, init) => (init?.method === "POST" ? post() : typeof now === "function" ? now() : json(now)));
  return {
    now: (next: Payment | (() => Response)) => {
      now = next;
    },
  };
}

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

/** The payment's page as the server drew it (no seconds: `withoutCode`), then its first read. */
async function show(first: Payment, locale: "fr" | "en" = "fr") {
  const result = renderPage(<PaymentView order={order} payment={withoutCode(first)} />, locale);
  await wait(0);
  return result;
}

beforeEach(() => {
  for (const mock of [push, refresh, toast.error, toast.success, fetchMock]) mock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.useFakeTimers({ now: new Date("2026-12-15T10:00:00.000Z") });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("after a 600 (story 08-11): the wait", () => {
  it("criterion 1: the amount, the number, another number at once, and the server’s time left whatever the phone’s clock says", async () => {
    vi.setSystemTime(new Date("1999-01-01T00:00:00.000Z"));
    api(payment({ duplicate: duplicate({ secondsLeft: 221 }) }));
    const { container, onError } = await show(payment({ duplicate: duplicate({ secondsLeft: 221 }) }));
    expect(text(container)).toContain("Paiement non abouti");
    expect(title()).toBe("Une demande vient d’être envoyée à ce numéro.");
    expect(text(container)).toContain("Une demande de 14 000 F a déjà été envoyée au +237 6 71 73 14 30 il y a peu. Cette fois, rien n’a été débité. Vous pourrez recommencer avec ce numéro dans 5 minutes au plus.");
    expect(text(container)).toContain("Ou payez tout de suite avec un autre numéro.");
    expect(screen.getByRole("timer")).toHaveTextContent("03:41");
    expect(screen.getByRole("timer")).toHaveAttribute("aria-live", "off");
    expect(screen.getByRole("timer")).toHaveAccessibleName("3 minutes et 41 secondes restantes");
    expect(text(container)).toContain("avant de pouvoir recommencer avec ce numéro");
    expect(button("Payer avec un autre numéro")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voir la commande" })).toHaveAttribute("href", `/orders/${REF}`);
    noButton("Payer quand même");
    noButton("Réessayer");
    expect(screen.queryByRole("link", { name: "Suivre l’autre paiement" })).toBeNull();
    await wait(2_000);
    expect(screen.getByRole("timer")).toHaveTextContent("03:39");
    expect(onError).not.toHaveBeenCalled();
  });

  it("criterion 1: the server’s render holds no seconds and no countdown; the page reads on mount, when shown again and at 0:00", async () => {
    const held = withoutCode(payment({ duplicate: duplicate({ secondsLeft: 221 }) }));
    expect(held.duplicate).toEqual(duplicate({ secondsLeft: null }));
    const read = api(() => new Response("", { status: 500 }));
    const { container } = await show(payment({ duplicate: duplicate({ secondsLeft: 221 }) }));
    expect(title()).toBe("Une demande vient d’être envoyée à ce numéro.");
    expect(screen.queryByRole("timer")).toBeNull();
    expect(container.textContent).not.toContain("avant de pouvoir");
    expect(reads()).toBe(1);
    read.now(payment({ duplicate: duplicate({ secondsLeft: 10 }) }));
    await act(async () => void window.dispatchEvent(new Event("pageshow")));
    expect(screen.getByRole("timer")).toHaveTextContent("00:10");
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    expect(reads()).toBe(3);
    // Nothing more is read until the count ends.
    await wait(9_000);
    expect(reads()).toBe(3);
  });

  it("criterion 1: at 0:00 it reads again every 3 s, and offers no « Payer quand même » until the API says READY", async () => {
    const read = api(payment({ duplicate: duplicate({ secondsLeft: 2 }) }));
    await show(payment());
    read.now(() => new Response("", { status: 500 }));
    await wait(2_000);
    expect(screen.getByRole("timer")).toHaveTextContent("00:00");
    noButton("Payer quand même");
    const at = reads();
    await wait(6_000);
    expect(reads()).toBe(at + 2);
    read.now(ready());
    await wait(3_000);
    expect(title()).toBe("Vous pouvez recommencer.");
    // Announced once: the new title, in a polite region; the seconds, in none.
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.closest("[aria-live]")).toHaveAttribute("aria-live", "polite");
    expect(heading.closest("[aria-atomic=true], [role=alert], [role=status]")).toBeNull();
    expect(document.querySelector("[aria-live=assertive]")).toBeNull();
    expect(button("Payer quand même")).toBeInTheDocument();
    expect(screen.queryByRole("timer")).toBeNull();
    const done = reads();
    await wait(60_000);
    expect(reads()).toBe(done);
  });

  it("another order’s request: named, followed, and read every 30 s", async () => {
    const read = api(payment({ duplicate: duplicate({ other: open, secondsLeft: 600 }) }));
    const { container, onError } = await show(payment({ duplicate: duplicate({ other: open }) }));
    expect(text(container)).toContain(`14 000 F sont déjà demandés au +237 6 71 73 14 30 pour votre commande ${OTHER}. Suivez d’abord cet autre paiement. Pour cette commande-ci, rien n’a été débité.`);
    expect(screen.getByRole("link", { name: "Suivre l’autre paiement" })).toHaveAttribute("href", `/orders/${OTHER}/pay`);
    const at = reads();
    await wait(30_000);
    expect(reads()).toBe(at + 1);
    // Refused meanwhile: no longer named.
    read.now(ready());
    await wait(30_000);
    expect(title()).toBe("Vous pouvez recommencer.");
    expect(screen.queryByRole("link", { name: "Suivre l’autre paiement" })).toBeNull();
    expect(onError).not.toHaveBeenCalled();
  });

  it("criterion 9: CLOSED: no countdown, no « Payer quand même »; another number while there is time, else only to order again", async () => {
    const read = api(payment({ duplicate: duplicate({ step: "CLOSED", secondsLeft: null }) }));
    const { container, onError } = await show(payment({ duplicate: duplicate({ step: "CLOSED", secondsLeft: null }) }));
    expect(title()).toBe("Ce numéro ne peut plus payer cette commande.");
    expect(text(container)).toMatch(/Vos livres sont réservés jusqu’à 11\sh\s15, et une nouvelle demande au \+237 6 71 73 14 30 n’est pas possible d’ici là\./);
    expect(text(container)).toMatch(/Payez avec un autre numéro, ou commandez de nouveau ces livres après 11\sh\s15\./);
    expect(button("Payer avec un autre numéro")).toBeInTheDocument();
    expect(screen.queryByRole("timer")).toBeNull();
    noButton("Payer quand même");

    read.now(payment({ duplicate: duplicate({ step: "CLOSED", secondsLeft: null, canPayOther: false }) }));
    await act(async () => void window.dispatchEvent(new Event("pageshow")));
    expect(text(container)).toMatch(/Vous pourrez commander de nouveau ces livres après 11\sh\s15\./);
    expect(text(container)).not.toContain("Payez avec un autre numéro");
    noButton("Payer avec un autre numéro");
    expect(screen.getByRole("link", { name: "Voir la commande" })).toBeInTheDocument();
    expect(onError).not.toHaveBeenCalled();
  });

  it("criterion 10: the order over, the page open or reopened: said over, nothing charged, « Voir la commande » alone", async () => {
    const read = api(payment({ duplicate: duplicate({ secondsLeft: 2 }) }));
    const { container } = await show(payment());
    read.now(payment({ orderEnded: true, duplicate: null }));
    await wait(2_000);
    expect(title()).toBe("Cette commande est terminée.");
    expect(text(container)).toContain("Rien n’a été débité pour cette demande. Vous pouvez commander de nouveau ces livres.");
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(screen.getByRole("link", { name: "Voir la commande" })).toBeInTheDocument();
    const at = reads();
    await wait(60_000);
    expect(reads()).toBe(at);
  });

  it.each([
    ["READY", ready()],
    ["CLOSED", payment({ duplicate: duplicate({ step: "CLOSED", secondsLeft: null }) })],
  ])("criterion 10: a %s page left open when the reservation ends says the order is over", async (_step, value) => {
    const read = api(value);
    await show(value);
    expect(reads()).toBe(1);
    // The reservation ends at 10:15.
    await wait(14 * 60_000);
    expect(reads()).toBe(1);
    read.now(payment({ orderEnded: true, duplicate: null }));
    await wait(60_000);
    expect(title()).toBe("Cette commande est terminée.");
    const at = reads();
    await wait(5 * 60_000);
    expect(reads()).toBe(at);
  });

  it("criterion 10: reopened on an ended order, nothing is read and nothing offered", async () => {
    api(payment({ orderEnded: true, duplicate: null }));
    await show(payment({ orderEnded: true, duplicate: null }));
    expect(title()).toBe("Cette commande est terminée.");
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(reads()).toBe(0);
  });
});

describe("« Payer quand même » (story 08-11)", () => {
  const overlay = () => within(screen.getByRole("alertdialog"));

  it("asks first; confirmed: sent with the yes, and the page follows the new request", async () => {
    const read = api(ready(), () => json(waiting(), 202));
    const { container, onError } = await show(ready());
    expect(title()).toBe("Vous pouvez recommencer.");
    expect(text(container)).toContain("La dernière demande de 14 000 F au +237 6 71 73 14 30 pour cette commande n’est pas passée : rien n’a été débité pour cette commande. Vous pouvez en envoyer une nouvelle.");
    button("Payer quand même").focus();
    await tap(button("Payer quand même"));
    expect(overlay().getByText("Envoyer une nouvelle demande ?")).toBeInTheDocument();
    expect(text(screen.getByRole("alertdialog"))).toContain("Une demande de 14 000 F a été envoyée au +237 6 71 73 14 30 il y a peu. Si cette demande a déjà été validée sur ce téléphone pour ces livres, ne confirmez pas : ils seraient payés deux fois.");
    expect(overlay().queryByRole("checkbox")).toBeNull();
    expect(posts()).toEqual([]);
    await tap(overlay().getByRole("button", { name: "Annuler" }));
    await closed();
    expect(openAlerts()).toEqual([]);
    expect(button("Payer quand même")).toHaveFocus();
    expect(posts()).toEqual([]);

    await tap(button("Payer quand même"));
    read.now(waiting());
    await tap(overlay().getByRole("button", { name: /^Payer 14/ }));
    expect(posts()).toEqual([{ operator: "MTN", msisdn: "671731430", confirmDuplicate: true }]);
    expect(title()).toBe("Confirmez sur votre téléphone.");
    expect(onError).not.toHaveBeenCalled();
  });

  it("while the answer is awaited it ignores taps, aria-disabled and not disabled", async () => {
    let answer: (response: Response) => void = () => {};
    api(ready(), () => new Promise<Response>((resolve) => (answer = resolve)));
    await show(ready());
    await tap(button("Payer quand même"));
    await tap(overlay().getByRole("button", { name: /^Payer 14/ }));
    const anyway = button("Payer quand même");
    expect(anyway).toHaveAttribute("aria-disabled", "true");
    expect(anyway).not.toBeDisabled();
    await tap(anyway);
    expect(openAlerts()).toEqual([]);
    expect(posts()).toHaveLength(1);
    await act(async () => answer(json(waiting(), 202)));
    await wait(0);
    expect(title()).toBe("Confirmez sur votre téléphone.");
  });

  it.each([
    [open, `Nous vérifions encore un paiement de 14 000 F demandé au +237 6 71 73 14 30 pour votre commande ${OTHER} : il peut encore aboutir. Ne confirmez que si vous acceptez de payer aussi cette commande-ci.`],
    [received, `Nous venons de recevoir 14 000 F du +237 6 71 73 14 30 pour votre commande ${OTHER}. Ne confirmez que si vous voulez payer aussi cette commande-ci.`],
  ] as const)("another order (%o) is named, and sent back as it was shown", async (other, words) => {
    api(ready({ other }));
    await show(ready({ other }));
    await tap(button("Payer quand même"));
    expect(text(screen.getByRole("alertdialog"))).toContain(words);
    await tap(overlay().getByRole("button", { name: /^Payer 14/ }));
    expect(posts()).toEqual([{ operator: "MTN", msisdn: "671731430", confirmDuplicate: true, confirmOther: other }]);
  });

  it("an open overlay closes when the page is no longer READY, or the other request changed", async () => {
    const read = api(ready({ other: open }));
    await show(ready({ other: open }));
    await tap(button("Payer quand même"));
    read.now(ready({ other: received }));
    await act(async () => void window.dispatchEvent(new Event("pageshow")));
    expect(openAlerts()).toEqual([]);
    await tap(button("Payer quand même"));
    read.now(payment({ duplicate: duplicate({ other: received }) }));
    await act(async () => void window.dispatchEvent(new Event("pageshow")));
    expect(openAlerts()).toEqual([]);
    expect(posts()).toEqual([]);
  });

  it("criterion 13: Orange: the box is asked; without it the overlay stays and says so beside the box, nothing is sent", async () => {
    const orange = ready({}, { operator: "ORANGE", msisdn: "690000006" });
    api(orange);
    const { onError } = await show(orange);
    await tap(button("Payer quand même"));
    const box = overlay().getByRole("checkbox");
    expect(box).not.toBeChecked();
    expect(box).toHaveAccessibleName(/^J’ai lu et j’accepte : je compose le code dans les 3 minutes sur le téléphone du \+237\s6\s90\s00\s00\s06\.$/);
    await tap(overlay().getByRole("button", { name: /^Payer 14/ }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(overlay().getByRole("alert")).toHaveTextContent("Cochez la case pour payer avec Orange Money.");
    expect(box).toHaveFocus();
    expect(posts()).toEqual([]);
    await tap(box);
    expect(overlay().queryByRole("alert")).toBeNull();
    await tap(overlay().getByRole("button", { name: /^Payer 14/ }));
    expect(posts()).toEqual([{ operator: "ORANGE", msisdn: "690000006", consent: true, confirmDuplicate: true }]);
    expect(onError).not.toHaveBeenCalled();
  });

  it("criterion 13: another opening is another consent: the box is unticked again", async () => {
    const orange = ready({}, { operator: "ORANGE", msisdn: "690000006" });
    api(orange);
    await show(orange);
    await tap(button("Payer quand même"));
    await tap(overlay().getByRole("checkbox"));
    expect(overlay().getByRole("checkbox")).toBeChecked();
    await tap(overlay().getByRole("button", { name: "Annuler" }));
    await closed();
    await tap(button("Payer quand même"));
    expect(overlay().getByRole("checkbox")).not.toBeChecked();
    await tap(overlay().getByRole("button", { name: /^Payer 14/ }));
    expect(posts()).toEqual([]);
  });

  it("criterion 11: an old tab: 409 with `here` shows what the API says now, no toast", async () => {
    const read = api(ready(), () => conflict("PAYMENT_DUPLICATE_WAIT", true));
    await show(ready());
    await tap(button("Payer quand même"));
    read.now(payment({ duplicate: duplicate({ secondsLeft: 290 }) }));
    await tap(overlay().getByRole("button", { name: /^Payer 14/ }));
    await wait(0);
    expect(title()).toBe("Une demande vient d’être envoyée à ce numéro.");
    expect(screen.getByRole("timer")).toHaveTextContent("04:50");
    expect(toast.error).not.toHaveBeenCalled();
    expect(openAlerts()).toEqual([]);
  });

  it("criterion 11: a lost answer, then a new 600 read: shown, and said unsure", async () => {
    const read = api(ready(), () => Promise.reject(new Error("offline")));
    await show(ready());
    await tap(button("Payer quand même"));
    read.now(payment({ duplicate: duplicate({ secondsLeft: 300 }) }));
    await tap(overlay().getByRole("button", { name: /^Payer 14/ }));
    await wait(0);
    expect(screen.getByRole("timer")).toHaveTextContent("05:00");
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Nous n’avons pas reçu la réponse."));
  });
});

describe("the number typed again in the sheet (story 08-11)", () => {
  const sheet = () => within(screen.getByRole("dialog"));
  const send = () => tap(sheet().getByRole("button", { name: /^Payer 14/ }));
  // By its label alone: in jsdom a closed overlay never leaves, and keeps the rest hidden from roles.
  const field = () => screen.getByLabelText("Numéro qui paie") as HTMLInputElement;
  /** « Payer » on the order page, the number prefilled from the order. */
  async function fromOrder(refused: Payment | null = null) {
    const result = renderPage(<PayOrder order={order} payment={refused} />);
    await tap(button(/^Payer 14/));
    return result;
  }

  it.each(["PAYMENT_DUPLICATE_WAIT", "PAYMENT_DUPLICATE_CONFIRM"] as const)("criterion 11: from the order page, %s with `here`: the payment page, no toast", async (code) => {
    api(payment(), () => conflict(code, true));
    await fromOrder(payment());
    await send();
    expect(push).toHaveBeenCalledWith(`/orders/${REF}/pay`);
    expect(toast.error).not.toHaveBeenCalled();
    expect(openAlerts()).toEqual([]);
  });

  it("criterion 11: an answer that cannot be read is treated as `here`", async () => {
    api(payment(), () => json({ error: { code: "PAYMENT_DUPLICATE_CONFIRM", message: "x" } }, 409));
    await fromOrder();
    await send();
    expect(push).toHaveBeenCalledWith(`/orders/${REF}/pay`);
  });

  it("criterion 11: from the order page, a lost answer and a new 600 read: the payment page, said unsure", async () => {
    api(payment(), () => Promise.reject(new Error("offline")));
    await fromOrder(payment({ failure: "REFUSED", duplicate: null }));
    await send();
    expect(push).toHaveBeenCalledWith(`/orders/${REF}/pay`);
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Nous n’avons pas reçu la réponse."));
  });

  it("criterion 11: from the payment page, « another number » typed as the same one: the page shows what `current` says now", async () => {
    const read = api(payment({ duplicate: duplicate({ secondsLeft: 100 }) }), () => conflict("PAYMENT_DUPLICATE_WAIT", true));
    await show(payment());
    await tap(button("Payer avec un autre numéro"));
    expect(field()).toHaveValue("");
    fireEvent.change(field(), { target: { value: "671 73 14 30" } });
    read.now(payment({ duplicate: duplicate({ secondsLeft: 80 }) }));
    await send();
    await closed();
    expect(openDialogs()).toEqual([]);
    expect(screen.getByRole("timer")).toHaveTextContent("01:19");
    expect(toast.error).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("a first « Payer », the other request under way: the overlay Held, then the sheet again with an empty number, focused", async () => {
    api(payment(), () => conflict("PAYMENT_DUPLICATE_WAIT", false, open, 481));
    const { onError } = await fromOrder();
    await send();
    await closed();
    expect(openDialogs()).toEqual([]);
    const held = () => within(screen.getByRole("alertdialog"));
    expect(held().getByText("Un paiement identique est en cours.")).toBeInTheDocument();
    expect(text(screen.getByRole("alertdialog"))).toContain(`14 000 F sont déjà demandés au +237 6 71 73 14 30 pour votre commande ${OTHER}. Suivez d’abord cet autre paiement. S’il n’aboutit pas, vous pourrez payer ici avec ce numéro dans 9 minutes au plus.`);
    expect(held().getByRole("button", { name: "Fermer" })).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    await tap(held().getByRole("button", { name: "Payer avec un autre numéro" }));
    // The overlay closes, then the sheet opens, then its number takes the focus: each on its own tick.
    await closed();
    await closed();
    expect(openAlerts()).toEqual([]);
    expect(field()).toHaveValue("");
    expect(field()).toHaveFocus();
    expect(onError).not.toHaveBeenCalled();
  });

  it("Held: « Suivre l’autre paiement » opens that order’s payment page", async () => {
    api(payment(), () => conflict("PAYMENT_DUPLICATE_WAIT", false, open, 481));
    await fromOrder();
    await send();
    await wait(0);
    await tap(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Suivre l’autre paiement" }));
    expect(push).toHaveBeenCalledWith(`/orders/${OTHER}/pay`);
  });

  it("a first « Payer », the other request older: the overlay Confirm, then sent again with the yes and what was shown", async () => {
    let calls = 0;
    api(payment(), () => (++calls === 1 ? conflict("PAYMENT_DUPLICATE_CONFIRM", false, open) : calls === 2 ? conflict("PAYMENT_DUPLICATE_CONFIRM", false, received) : json(waiting(), 202)));
    await fromOrder();
    await send();
    await wait(0);
    const confirm = () => within(screen.getByRole("alertdialog"));
    expect(text(screen.getByRole("alertdialog"))).toContain("il peut encore aboutir");
    await tap(confirm().getByRole("button", { name: /^Payer 14/ }));
    await wait(0);
    // It changed meanwhile: asked again with the new words.
    expect(text(screen.getByRole("alertdialog"))).toContain("Nous venons de recevoir 14 000 F");
    await tap(confirm().getByRole("button", { name: /^Payer 14/ }));
    expect(posts()).toEqual([
      { operator: "MTN", msisdn: "671731430" },
      { operator: "MTN", msisdn: "671731430", confirmDuplicate: true, confirmOther: open },
      { operator: "MTN", msisdn: "671731430", confirmDuplicate: true, confirmOther: received },
    ]);
    expect(push).toHaveBeenCalledWith(`/orders/${REF}/pay`);
  });

  it("an Orange payer whose box is ticked sends the consent again, with no second box", async () => {
    let calls = 0;
    api(payment(), () => (++calls === 1 ? conflict("PAYMENT_DUPLICATE_CONFIRM", false, open) : json(waiting(), 202)));
    renderPage(<PayOrder order={{ ...order, handover: { recipientPhone: "+237690000006" } } as unknown as Order} />);
    await tap(button(/^Payer 14/));
    await tap(sheet().getByRole("checkbox"));
    await send();
    await wait(0);
    expect(within(screen.getByRole("alertdialog")).queryByRole("checkbox")).toBeNull();
    await tap(within(screen.getByRole("alertdialog")).getByRole("button", { name: /^Payer 14/ }));
    expect(posts()[1]).toEqual({ operator: "ORANGE", msisdn: "690000006", consent: true, confirmDuplicate: true, confirmOther: open });
  });

  it("another refusal on the payment page: toast, close, and the payment read again", async () => {
    const read = api(payment(), () => json({ error: { code: "ORDER_SHOP_UNAVAILABLE", message: "x" } }, 409));
    await show(payment());
    await tap(button("Payer avec un autre numéro"));
    fireEvent.change(field(), { target: { value: "671 73 14 31" } });
    const at = reads();
    read.now(payment({ duplicate: duplicate({ secondsLeft: 40 }) }));
    await send();
    await closed();
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Cette boutique ne prend plus de commandes"));
    expect(refresh).toHaveBeenCalled();
    expect(reads()).toBeGreaterThan(at);
    expect(openDialogs()).toEqual([]);
  });
});

describe("criteria 14: every screen in both languages, no code on it, and the focus never lost", () => {
  const forbidden = /600|MMGate|doublon|duplicate|opération|PAYMENT_|\bWAIT\b|\bREADY\b|\bCLOSED\b/i;
  const screens: Array<[string, Payment]> = [
    ["Wait", payment()],
    ["Wait, another order", payment({ duplicate: duplicate({ other: open }) })],
    ["Ready", ready()],
    ["Ready, another order", ready({ other: received })],
    ["Closed", payment({ duplicate: duplicate({ step: "CLOSED", secondsLeft: null, other: open }) })],
    ["Closed, no other number", payment({ duplicate: duplicate({ step: "CLOSED", secondsLeft: null, canPayOther: false }) })],
    ["Ended", payment({ orderEnded: true, duplicate: null })],
  ];

  it.each(screens.flatMap(([name, value]) => (["fr", "en"] as const).map((locale) => [name, locale, value] as const)))("%s (/%s)", async (_name, locale, value) => {
    api(value);
    const { container, onError } = await show(value, locale);
    expect(title()).not.toBe("");
    expect(container.textContent).not.toMatch(forbidden);
    if (locale === "en") expect(text(container)).not.toMatch(/votre|paiement|numéro|demande/i);
    if (value.duplicate && value.duplicate.step !== "CLOSED") {
      expect(text(container)).toContain("+237 6 71 73 14 30");
      expect(text(container)).toContain(locale === "fr" ? "14 000 F" : "14,000");
    }
    if (value.duplicate?.step === "READY") {
      await tap(button(locale === "fr" ? "Payer quand même" : "Pay anyway"));
      expect(screen.getByRole("alertdialog").textContent).not.toMatch(forbidden);
      expect(screen.getByRole("alertdialog")).toHaveAccessibleDescription();
    }
    expect(onError).not.toHaveBeenCalled();
  });

  const amountAt = "14,000 FCFA";
  const N = "+237 6 71 73 14 30";
  const EN: Array<[string, Payment, string[]]> = [
    ["Wait", payment(), ["A request was just sent to this number.", `A request for ${amountAt} was already sent to ${N} a short while ago. This time, nothing was charged. You can try again with this number in 5 minutes at most.`, "Or pay now with another number.", "before you can try again with this number", "Pay with another number", "See the order"]],
    ["Wait, another order", payment({ duplicate: duplicate({ other: open }) }), [`${amountAt} is already being requested from ${N} for your order ${OTHER}. Follow that payment first. For this order, nothing was charged.`, "Follow the other payment"]],
    ["Ready", ready(), ["You can try again.", `The last request for ${amountAt} to ${N} for this order did not go through: nothing was charged for this order. You can send a new one.`, "Pay anyway"]],
    ["Ready, still checked", ready({ other: open }), [`Separately, we are still checking a payment of ${amountAt} requested from ${N} for your order ${OTHER}: it may still go through.`]],
    ["Ready, received", ready({ other: received }), [`Separately, we have just received ${amountAt} from ${N} for your order ${OTHER}.`]],
    ["Closed", payment({ duplicate: duplicate({ step: "CLOSED", secondsLeft: null }) }), ["This number can no longer pay for this order.", `Your books are reserved until 11:15, and a new request to ${N} is not possible before then.`, "Pay with another number, or order these books again after 11:15."]],
    ["Closed, no other number", payment({ duplicate: duplicate({ step: "CLOSED", secondsLeft: null, canPayOther: false }) }), ["You can order these books again after 11:15."]],
    ["Ended", payment({ orderEnded: true, duplicate: null }), ["This order is over.", "Nothing was charged for this request. You can order these books again."]],
    ["Not said", payment({ duplicate: null }), ["Nothing was charged for this order. You can pay with another number."]],
  ];

  it.each(EN)("%s: the English words", async (_name, value, words) => {
    api(value);
    const { container } = await show(value, "en");
    for (const sentence of words) expect(text(container)).toContain(sentence);
  });

  it.each([
    [null, `A request for 14,000 FCFA was sent to ${N} a short while ago. If it was already approved on that phone for these books, do not confirm: they would be paid twice.`],
    [open, `We are still checking a payment of 14,000 FCFA requested from ${N} for your order ${OTHER}: it may still go through. Confirm only if you agree to pay for this order as well.`],
    [received, `We have just received 14,000 FCFA from ${N} for your order ${OTHER}. Confirm only if you want to pay for this order as well.`],
  ] as const)("the overlay’s English words (%o)", async (other, words) => {
    api(ready({ other }));
    await show(ready({ other }), "en");
    await tap(button("Pay anyway"));
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveAccessibleName("Send a new request?");
    expect(text(dialog)).toContain(words);
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeInTheDocument();
  });

  it("Held: the English words", async () => {
    api(payment(), () => conflict("PAYMENT_DUPLICATE_WAIT", false, open, 61));
    renderPage(<PayOrder order={order} />, "en");
    await tap(button(/^Pay 14/));
    await tap(within(screen.getByRole("dialog")).getByRole("button", { name: /^Pay 14/ }));
    await closed();
    const held = screen.getByRole("alertdialog");
    expect(text(held)).toContain(`14,000 FCFA is already being requested from +237 6 71 73 14 30 for your order ${OTHER}. Follow that payment first. If it does not go through, you can pay here with this number in 2 minutes at most.`);
    expect(within(held).getByRole("button", { name: "Follow the other payment" })).toBeInTheDocument();
    expect(within(held).getByRole("button", { name: "Pay with another number" })).toBeInTheDocument();
  });

  it.each(["fr", "en"] as const)("Held (/%s): its words, no code on it, and « Fermer » gives the focus back to « Payer »", async (locale) => {
    api(payment(), () => conflict("PAYMENT_DUPLICATE_WAIT", false, open, 61));
    const { onError } = renderPage(<PayOrder order={order} />, locale);
    const pay = button(locale === "fr" ? /^Payer 14/ : /^Pay 14/);
    pay.focus();
    await tap(pay);
    await tap(within(screen.getByRole("dialog")).getByRole("button", { name: locale === "fr" ? /^Payer 14/ : /^Pay 14/ }));
    await closed();
    const held = screen.getByRole("alertdialog");
    expect(held).toHaveAccessibleName(locale === "fr" ? "Un paiement identique est en cours." : "An identical payment is under way.");
    expect(held).toHaveAccessibleDescription(new RegExp(locale === "fr" ? "dans 2 minutes au plus" : "in 2 minutes at most"));
    expect(text(held)).toContain("+237 6 71 73 14 30");
    expect(text(held)).toContain(OTHER);
    expect(held.textContent).not.toMatch(forbidden);
    if (locale === "en") expect(text(held)).not.toMatch(/votre|paiement|numéro|demande/i);
    await tap(within(held).getByRole("button", { name: locale === "fr" ? "Fermer" : "Close" }));
    await closed();
    expect(openAlerts()).toEqual([]);
    expect(pay).toHaveFocus();
    expect(posts()).toHaveLength(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it("the buttons stay the same elements from Wait to Ready to Closed, and keep the focus", async () => {
    const read = api(payment({ duplicate: duplicate({ secondsLeft: 2 }) }));
    await show(payment());
    const other = button("Payer avec un autre numéro");
    const back = screen.getByRole("link", { name: "Voir la commande" });
    other.focus();
    read.now(ready());
    await wait(2_000);
    expect(title()).toBe("Vous pouvez recommencer.");
    expect(button("Payer avec un autre numéro")).toBe(other);
    expect(screen.getByRole("link", { name: "Voir la commande" })).toBe(back);
    expect(other).toHaveFocus();
    read.now(payment({ duplicate: duplicate({ step: "CLOSED", secondsLeft: null }) }));
    await act(async () => void window.dispatchEvent(new Event("pageshow")));
    expect(other).toHaveFocus();
  });

  it("an overlay closed by what the page reads leaves the focus on the new title", async () => {
    const read = api(ready());
    await show(ready());
    button("Payer quand même").focus();
    await tap(button("Payer quand même"));
    expect(screen.getByRole("alertdialog")).toContainElement(document.activeElement as HTMLElement);
    read.now(payment());
    await act(async () => void window.dispatchEvent(new Event("pageshow")));
    await wait(1_000);
    expect(openAlerts()).toEqual([]);
    expect(document.querySelector("h1")).toHaveFocus();
  });

  it("when the focused element goes, the focus moves to the new title", async () => {
    const read = api(ready());
    await show(ready());
    button("Payer quand même").focus();
    await act(async () => void fireEvent.focus(button("Payer quand même")));
    read.now(payment());
    await act(async () => void window.dispatchEvent(new Event("pageshow")));
    await wait(100);
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });
});

/** Review round 1 of story 08-11. */
const down = () => new Response("", { status: 500 });
const pageshow = () => act(async () => void window.dispatchEvent(new Event("pageshow")));

describe("the page’s first read fails (story 08-11)", () => {
  it("WAIT: read again every 3 s until one succeeds, then the countdown, and no more", async () => {
    const read = api(down);
    await show(payment({ duplicate: duplicate({ secondsLeft: 221 }) }));
    expect(screen.queryByRole("timer")).toBeNull();
    await wait(3_000);
    expect(reads()).toBe(2);
    read.now(payment({ duplicate: duplicate({ secondsLeft: 200 }) }));
    await wait(3_000);
    expect(screen.getByRole("timer")).toHaveTextContent("03:20");
    const at = reads();
    await wait(30_000);
    expect(reads()).toBe(at);
  });

  it("READY: no « Payer quand même » from the server’s render, offered once a read succeeds", async () => {
    const read = api(down);
    await show(ready());
    expect(title()).toBe("Vous pouvez recommencer.");
    noButton("Payer quand même");
    read.now(ready());
    await wait(3_000);
    expect(button("Payer quand même")).toBeInTheDocument();
  });

  it("an order that ended meanwhile is said over by a later read", async () => {
    const read = api(down);
    await show(payment());
    read.now(payment({ orderEnded: true, duplicate: null }));
    await wait(3_000);
    expect(title()).toBe("Cette commande est terminée.");
  });
});

describe("Held: no wait is promised that the reservation cannot hold (story 08-11)", () => {
  it.each([
    ["fr", false, /^Payer 14/, `14 000 F sont déjà demandés au +237 6 71 73 14 30 pour votre commande ${OTHER}. Suivez d’abord cet autre paiement. Ici, vos livres sont réservés jusqu’à 11 h 15 : il ne reste pas assez de temps pour attendre puis redemander à ce numéro. Payez avec un autre numéro, ou commandez de nouveau ces livres après 11 h 15.`],
    ["fr", undefined, /^Payer 14/, "il ne reste pas assez de temps pour attendre puis redemander à ce numéro"],
    ["en", false, /^Pay 14/, `14,000 FCFA is already being requested from +237 6 71 73 14 30 for your order ${OTHER}. Follow that payment first. Here, your books are reserved until 11:15: there is not enough time left to wait and then ask this number again. Pay with another number, or order these books again after 11:15.`],
  ] as const)("/%s, payableAfterWait %s", async (locale, payable, pay, words) => {
    api(payment(), () => json({ error: { code: "PAYMENT_DUPLICATE_WAIT", message: "x", details: { here: false, secondsLeft: 600, other: open, payableAfterWait: payable } } }, 409));
    const { onError } = renderPage(<PayOrder order={order} />, locale);
    await tap(button(pay));
    await tap(within(screen.getByRole("dialog")).getByRole("button", { name: pay }));
    await closed();
    const held = text(screen.getByRole("alertdialog"));
    expect(held.replace(/(\d) h (\d)/g, "$1 h $2")).toContain(words);
    expect(held).not.toMatch(/dans \d+ minutes? au plus|in \d+ minutes? at most/);
    expect(onError).not.toHaveBeenCalled();
  });
});

describe("Ready, Wait and Closed say which order the money words are about (story 08-11)", () => {
  const opened = `Par ailleurs, nous vérifions encore un paiement de 14 000 F demandé au +237 6 71 73 14 30 pour votre commande ${OTHER} : il peut encore aboutir.`;
  const came = `Par ailleurs, nous venons de recevoir 14 000 F du +237 6 71 73 14 30 pour votre commande ${OTHER}.`;

  it.each([
    ["Ready, still checked", ready({ other: open }), opened],
    ["Ready, received", ready({ other: received }), came],
    ["Wait, received", payment({ duplicate: duplicate({ other: received }) }), came],
    ["Closed, still checked", payment({ duplicate: duplicate({ step: "CLOSED", secondsLeft: null, other: open }) }), opened],
    ["Closed, received", payment({ duplicate: duplicate({ step: "CLOSED", secondsLeft: null, other: received }) }), came],
  ])("%s", async (_name, value, words) => {
    api(value);
    const { container } = await show(value);
    expect(text(container)).toContain(words);
  });

  it("with no other order, or one already named by the wait, nothing is added", async () => {
    api(ready());
    const first = await show(ready());
    expect(text(first.container)).not.toContain("Par ailleurs");
    first.unmount();
    api(payment({ duplicate: duplicate({ other: open }) }));
    const second = await show(payment({ duplicate: duplicate({ other: open }) }));
    expect(text(second.container)).not.toContain("Par ailleurs");
  });
});

describe("a 409 is never answered by silence (story 08-11)", () => {
  const overlay = () => within(screen.getByRole("alertdialog"));

  it("the read that follows it fails: said", async () => {
    const read = api(ready(), () => conflict("PAYMENT_DUPLICATE_WAIT", true));
    await show(ready());
    await tap(button("Payer quand même"));
    read.now(down);
    await tap(overlay().getByRole("button", { name: /^Payer 14/ }));
    await closed();
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith("Nous n’arrivons pas à vérifier le paiement pour le moment. Réessayez dans un instant.");
  });

  it("a read the page makes by itself that fails says nothing", async () => {
    api(down);
    await show(ready());
    await wait(9_000);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it.each([
    ["another order’s money just came", null, received, "Nous venons de recevoir 14 000 F"],
    ["what was named has changed", open, received, "Nous venons de recevoir 14 000 F"],
    ["what was named no longer counts", open, null, "a été envoyée au +237 6 71 73 14 30 il y a peu"],
  ] as const)("« Payer quand même » answered CONFIRM, %s: asked again with the new words", async (_name, shown, found, words) => {
    let calls = 0;
    const read = api(ready({ other: shown }), () => (++calls === 1 ? conflict("PAYMENT_DUPLICATE_CONFIRM", true, found) : json(waiting(), 202)));
    const { onError } = await show(ready({ other: shown }));
    await tap(button("Payer quand même"));
    read.now(ready({ other: found }));
    await tap(overlay().getByRole("button", { name: /^Payer 14/ }));
    await closed();
    expect(text(screen.getByRole("alertdialog"))).toContain(words);
    expect(posts()).toHaveLength(1);
    await tap(overlay().getByRole("button", { name: /^Payer 14/ }));
    expect(posts()[1]).toEqual({ operator: "MTN", msisdn: "671731430", confirmDuplicate: true, ...(found ? { confirmOther: found } : {}) });
    expect(toast.error).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });
});

describe("the end of the reservation, counted from the API’s seconds (story 08-11)", () => {
  it.each(["READY", "CLOSED"] as const)("%s: a phone an hour behind still reads at the end of the reservation", async (step) => {
    vi.setSystemTime(new Date("2026-12-15T09:00:00.000Z"));
    const value = payment({ duplicate: duplicate({ step, secondsLeft: null, holdSecondsLeft: 15 * 60 }) });
    const read = api(value);
    await show(value);
    const at = reads();
    await wait(14 * 60_000);
    expect(reads()).toBe(at);
    read.now(payment({ orderEnded: true, duplicate: null }));
    await wait(60_000);
    expect(title()).toBe("Cette commande est terminée.");
  });

  it("the server’s render holds no count of it", () => {
    expect(withoutCode(ready({ holdSecondsLeft: 600 })).duplicate?.holdSecondsLeft).toBeNull();
  });
});

describe("an order that has not ended is never said over (story 08-11)", () => {
  it.each([
    ["no duplicate", payment({ duplicate: null })],
    ["a step this page does not know", payment({ duplicate: duplicate({ step: "LATER" as Duplicate["step"] }) })],
  ])("%s: nothing promised, another number offered, read again", async (_name, value) => {
    const read = api(value);
    const { container, onError } = await show(value);
    expect(title()).toBe("Une demande vient d’être envoyée à ce numéro.");
    expect(text(container)).toContain("Pour cette commande, rien n’a été débité. Vous pouvez payer avec un autre numéro.");
    expect(text(container)).not.toContain("5 minutes");
    expect(screen.queryByRole("timer")).toBeNull();
    noButton("Payer quand même");
    expect(button("Payer avec un autre numéro")).toBeInTheDocument();
    expect(reads()).toBeGreaterThan(0);
    read.now(ready());
    await pageshow();
    expect(title()).toBe("Vous pouvez recommencer.");
    expect(onError).not.toHaveBeenCalled();
  });
});

/** Review round 2 of story 08-11. */
const overlayNow = () => within(screen.getByRole("alertdialog"));
const closedScreen = (over: Partial<Duplicate> = {}) => payment({ duplicate: duplicate({ step: "CLOSED", secondsLeft: null, ...over }) });
/** The next read waits until this is called with its answer. */
function slowRead() {
  let answer: (response: Response) => void = () => {};
  fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (answer = resolve)));
  return (value: Payment) => act(async () => answer(json(value)));
}

describe("CLOSED while another order’s request is under way: it may be refused, so nothing is said to be over for this number (story 08-11)", () => {
  it.each([
    ["fr", "Ce numéro ne peut pas payer cette commande pour le moment.", /une nouvelle demande au \+237 6 71 73 14 30 n’est pas possible pour le moment\./, /ne peut plus|d’ici là/],
    ["en", "This number cannot pay for this order right now.", /a new request to \+237 6 71 73 14 30 is not possible right now\./, /can no longer|before then/],
  ] as const)("/%s", async (locale, heading, words, never) => {
    api(closedScreen({ other: open }));
    const { container, onError } = await show(closedScreen({ other: open }), locale);
    expect(title()).toBe(heading);
    expect(text(container)).toMatch(words);
    expect(text(container)).not.toMatch(never);
    expect(onError).not.toHaveBeenCalled();
  });

  it("another order’s money received holds nothing: this number stays said closed", async () => {
    api(closedScreen({ other: received }));
    await show(closedScreen({ other: received }));
    expect(title()).toBe("Ce numéro ne peut plus payer cette commande.");
  });
});

describe("under 4 minutes of reservation, « another number » is an MTN one (story 08-11)", () => {
  it.each([
    ["fr", "Ou payez tout de suite avec un autre numéro.", "Ou payez tout de suite avec un autre numéro (MTN seulement)."],
    ["en", "Or pay now with another number.", "Or pay now with another number (MTN only)."],
  ] as const)("Wait (/%s): said once Orange has no time left", async (locale, before, after) => {
    const value = payment({ duplicate: duplicate({ orangeSecondsLeft: 2 }) });
    api(value);
    const { container, onError } = await show(value, locale);
    expect(text(container)).toContain(before);
    await wait(2_000);
    expect(text(container)).toContain(after);
    expect(onError).not.toHaveBeenCalled();
  });

  it.each([
    ["fr", /Payez avec un autre numéro \(MTN seulement\), ou commandez de nouveau ces livres après 11\sh\s15\./],
    ["en", /Pay with another number \(MTN only\), or order these books again after 11:15\./],
  ] as const)("Closed (/%s), the server’s render too", async (locale, words) => {
    const value = closedScreen({ orangeSecondsLeft: 0 });
    api(down);
    const { container, onError } = await show(value, locale);
    expect(text(container)).toMatch(words);
    expect(onError).not.toHaveBeenCalled();
  });

  it("the server’s render keeps only that it is over for Orange, which stays true", () => {
    expect(withoutCode(ready({ orangeSecondsLeft: 0, askSecondsLeft: 30 })).duplicate).toMatchObject({ orangeSecondsLeft: 0, askSecondsLeft: null });
    expect(withoutCode(ready({ orangeSecondsLeft: 30 })).duplicate?.orangeSecondsLeft).toBeNull();
  });

  it.each([
    ["fr", /^Payer 14/, "Payez avec un autre numéro, ou commandez", "Payez avec un autre numéro (MTN seulement), ou commandez"],
    ["en", /^Pay 14/, "Pay with another number, or order", "Pay with another number (MTN only), or order"],
  ] as const)("Held, too late to wait (/%s)", async (locale, pay, before, after) => {
    api(payment(), () => json({ error: { code: "PAYMENT_DUPLICATE_WAIT", message: "x", details: { here: false, secondsLeft: 600, other: open, payableAfterWait: false, orangeSecondsLeft: 30 } } }, 409));
    const { onError } = renderPage(<PayOrder order={order} />, locale);
    await tap(button(pay));
    await tap(within(screen.getByRole("dialog")).getByRole("button", { name: pay }));
    await closed();
    expect(text(screen.getByRole("alertdialog"))).toContain(before);
    await wait(30_000);
    expect(text(screen.getByRole("alertdialog"))).toContain(after);
    expect(onError).not.toHaveBeenCalled();
  });
});

describe("after a 409, a failed read is tried again (story 08-11)", () => {
  it("until the page can name what the API found; nothing out of date is offered meanwhile", async () => {
    const read = api(ready(), () => conflict("PAYMENT_DUPLICATE_CONFIRM", true, received));
    const { container } = await show(ready());
    await tap(button("Payer quand même"));
    read.now(down);
    await tap(overlayNow().getByRole("button", { name: /^Payer 14/ }));
    await closed();
    await wait(6_000);
    noButton("Payer quand même");
    read.now(ready({ other: received }));
    await wait(3_000);
    expect(text(container)).toContain(`nous venons de recevoir 14 000 F du +237 6 71 73 14 30 pour votre commande ${OTHER}.`);
    expect(button("Payer quand même")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledTimes(1);
    const done = reads();
    await wait(30_000);
    expect(reads()).toBe(done);
  });
});

describe("a new wait is counted from the answer (story 08-11)", () => {
  it("not from before the request was sent", async () => {
    let answer: (response: Response) => void = () => {};
    api(ready(), () => new Promise<Response>((resolve) => (answer = resolve)));
    await show(ready());
    await tap(button("Payer quand même"));
    await tap(overlayNow().getByRole("button", { name: /^Payer 14/ }));
    await wait(20_000);
    await act(async () => answer(json(payment({ duplicate: duplicate({ secondsLeft: 300 }) }), 202)));
    await wait(0);
    expect(screen.getByRole("timer")).toHaveTextContent("05:00");
  });
});

describe("an order whose total changed since the request (story 08-11)", () => {
  it("what is asked now, and of another order, is the order’s total; the past request keeps its amount", async () => {
    const value = ready({ other: open });
    api(value);
    const { container } = renderPage(<PaymentView order={{ ...order, totalXaf: 14_500 }} payment={withoutCode(value)} />);
    await wait(0);
    expect(text(container)).toContain("La dernière demande de 14 000 F");
    expect(text(container)).toContain("nous vérifions encore un paiement de 14 500 F");
    await tap(button("Payer quand même"));
    expect(text(screen.getByRole("alertdialog"))).toContain("Nous vérifions encore un paiement de 14 500 F");
    expect(overlayNow().getByRole("button", { name: /^Payer 14.500/ })).toBeInTheDocument();
  });
});

describe("a READY page left open reads when this number can no longer be asked (story 08-11)", () => {
  it("at the operator’s minimum, counted from the API’s seconds", async () => {
    vi.setSystemTime(new Date("2026-12-15T09:00:00.000Z"));
    const value = ready({ holdSecondsLeft: 15 * 60, askSecondsLeft: 13 * 60 });
    const read = api(value);
    await show(value);
    const at = reads();
    await wait(12 * 60_000);
    expect(reads()).toBe(at);
    read.now(closedScreen());
    await wait(60_000);
    expect(title()).toBe("Ce numéro ne peut plus payer cette commande.");
    noButton("Payer quand même");
  });
});

describe("an older answer never replaces a newer one (story 08-11)", () => {
  it("a read overtaken by another read", async () => {
    const read = api(ready());
    await show(ready());
    const late = slowRead();
    await pageshow();
    read.now(payment({ orderEnded: true, duplicate: null }));
    await pageshow();
    await late(ready());
    expect(title()).toBe("Cette commande est terminée.");
  });

  it("a read overtaken by « Payer quand même »", async () => {
    api(ready());
    await show(ready());
    const late = slowRead();
    await pageshow();
    await tap(button("Payer quand même"));
    await tap(overlayNow().getByRole("button", { name: /^Payer 14/ }));
    await late(ready());
    expect(title()).toBe("Confirmez sur votre téléphone.");
  });

  it("the count never goes above what the API gave, the phone’s clock set back meanwhile", async () => {
    const value = payment({ duplicate: duplicate({ secondsLeft: 100 }) });
    api(value);
    await show(value);
    vi.setSystemTime(new Date("2026-12-15T09:00:00.000Z"));
    await wait(1_000);
    expect(screen.getByRole("timer")).toHaveTextContent("01:40");
  });
});

describe("the journal’s line of a confirmation (story 08-11)", () => {
  it("speaks of a new request, never of money received", () => {
    expect(messages.journal.actions.PAYMENT_DUPLICATE_CONFIRMED).toBe("Nouvelle demande confirmée par le lecteur");
    expect(english.journal.actions.PAYMENT_DUPLICATE_CONFIRMED).toBe("New request confirmed by the reader");
  });
});

/** Review round 3 of story 08-11. */
/** A tap on the page that leads to a read it must tell of: the same number typed again, answered `here`. */
async function typedAgain() {
  await tap(button("Payer avec un autre numéro"));
  const sheet = () => within(screen.getByRole("dialog"));
  fireEvent.change(sheet().getByRole("textbox"), { target: { value: "671731430" } });
  await tap(sheet().getByRole("button", { name: /^Payer 14/ }));
}

describe("a tap’s read overtaken by another read that fails is still told (story 08-11)", () => {
  /** « Payer quand même » answered 409 `here`, and the read it asks for kept waiting: returns what answers that read. */
  async function tapWithSlowRead() {
    let late: ReturnType<typeof slowRead> | undefined;
    const read = api(ready(), () => {
      late = slowRead();
      return conflict("PAYMENT_DUPLICATE_WAIT", true);
    });
    await show(ready());
    await tap(button("Payer quand même"));
    await tap(overlayNow().getByRole("button", { name: /^Payer 14/ }));
    return { read, late: late! };
  }

  it("once, and nothing out of date is offered until a read succeeds", async () => {
    const { read, late } = await tapWithSlowRead();
    read.now(down);
    await pageshow();
    await late(ready());
    await closed();
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith("Nous n’arrivons pas à vérifier le paiement pour le moment. Réessayez dans un instant.");
    noButton("Payer quand même");
    await wait(9_000);
    expect(toast.error).toHaveBeenCalledTimes(1);
    read.now(ready());
    await wait(3_000);
    expect(button("Payer quand même")).toBeInTheDocument();
  });

  it("not told when the read that overtook it succeeded, nor by a later failure", async () => {
    const { read, late } = await tapWithSlowRead();
    await pageshow();
    await late(ready());
    read.now(down);
    await pageshow();
    await closed();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe("a read that fails after a tap forgets no count that had ended (story 08-11)", () => {
  it.each([
    ["fr", "Ou payez tout de suite avec un autre numéro (MTN seulement)."],
    ["en", "Or pay now with another number (MTN only)."],
  ] as const)("Orange’s time over (/%s): « MTN only » stays", async (locale, words) => {
    const value = payment({ duplicate: duplicate({ orangeSecondsLeft: 2 }) });
    const read = api(value, () => conflict("PAYMENT_DUPLICATE_WAIT", true));
    const { container } = renderPage(<PaymentView order={order} payment={withoutCode(value)} />, locale);
    await wait(2_000);
    expect(text(container)).toContain(words);
    read.now(down);
    await tap(button(locale === "fr" ? "Payer avec un autre numéro" : "Pay with another number"));
    const sheet = () => within(screen.getByRole("dialog"));
    fireEvent.change(sheet().getByRole("textbox"), { target: { value: "671731430" } });
    await tap(sheet().getByRole("button", { name: locale === "fr" ? /^Payer 14/ : /^Pay 14/ }));
    await closed();
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(text(container)).toContain(words);
  });

  it("this number’s time over: CLOSED keeps its final words", async () => {
    const value = closedScreen({ other: open, askSecondsLeft: 2 });
    const read = api(value, () => conflict("PAYMENT_DUPLICATE_WAIT", true));
    await show(value);
    await wait(2_000);
    read.now(down);
    await typedAgain();
    await closed();
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(title()).toBe("Ce numéro ne peut plus payer cette commande.");
  });
});

describe("CLOSED with another order’s request under way, this number’s time over: « for now » is no longer said (story 08-11)", () => {
  it.each([
    ["fr", "Ce numéro ne peut plus payer cette commande.", /n’est pas possible d’ici là\./, /pour le moment/],
    ["en", "This number can no longer pay for this order.", /is not possible before then\./, /right now/],
  ] as const)("/%s", async (locale, heading, words, never) => {
    const value = closedScreen({ other: open, askSecondsLeft: 0 });
    api(value);
    const { container, onError } = await show(value, locale);
    expect(title()).toBe(heading);
    expect(text(container)).toMatch(words);
    expect(text(container)).not.toMatch(never);
    expect(onError).not.toHaveBeenCalled();
  });

  it("said over as the count ends on a page left open, with no read of its own", async () => {
    const value = closedScreen({ other: open, askSecondsLeft: 2 });
    api(value);
    await show(value);
    expect(title()).toBe("Ce numéro ne peut pas payer cette commande pour le moment.");
    const at = reads();
    await wait(2_000);
    expect(title()).toBe("Ce numéro ne peut plus payer cette commande.");
    expect(reads()).toBe(at);
  });

  it("the server’s render keeps that it is over, which stays true", async () => {
    const value = closedScreen({ other: open, askSecondsLeft: 0 });
    expect(withoutCode(value).duplicate?.askSecondsLeft).toBe(0);
    api(down);
    await show(value);
    expect(title()).toBe("Ce numéro ne peut plus payer cette commande.");
  });
});

describe("READY under Orange’s minimum: « another number » is said to be an MTN one (story 08-11)", () => {
  it.each([
    ["fr", "Ou payez tout de suite avec un autre numéro (MTN seulement)."],
    ["en", "Or pay now with another number (MTN only)."],
  ] as const)("/%s", async (locale, words) => {
    const value = ready({ orangeSecondsLeft: 2 });
    api(value);
    const { container, onError } = await show(value, locale);
    expect(text(container)).not.toContain(words.slice(0, 12));
    await wait(2_000);
    expect(text(container)).toContain(words);
    expect(onError).not.toHaveBeenCalled();
  });

  it("in the server’s render too", async () => {
    const value = ready({ orangeSecondsLeft: 0 });
    api(down);
    const { container } = await show(value);
    expect(text(container)).toContain("Ou payez tout de suite avec un autre numéro (MTN seulement).");
  });
});
