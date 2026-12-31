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
const { CLIENT_NAMESPACES, pickMessages } = await import("@/lib/client-messages");

const REF = "BNH-1512-0001";
const CODE = "#150*47*000000#";
const order = {
  ref: REF,
  status: "PENDING_PAYMENT",
  mode: "CUSTOMER_PICKUP",
  totalXaf: 14_000,
  handover: { recipientPhone: "+237690000000" },
  store: { slug: "page-237", name: "Page 237", district: "Bastos", address: null },
  holdExpiresAt: "2026-12-15T10:15:00.000Z",
} as unknown as Order;
type Dial = NonNullable<Payment["dial"]>;
const dial = (step: Dial["step"], secondsLeft = 180): Dial => (step === "OPEN" ? { step, code: CODE, secondsLeft } : { step, code: null, secondsLeft: null });
const payment = (over: Partial<Payment> = {}): Payment => ({ paymentId: "p1", state: "WAITING_PHONE", failure: null, operator: "ORANGE", msisdn: "690000000", amountXaf: 14_000, orderEnded: false, dial: dial("OPEN"), duplicate: null, ...over });

const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const answers = (body: Payment) => fetchMock.mockImplementation(async () => json(body));
const text = (node: Element | null) => (node?.textContent ?? "").replace(/[\u00a0\u202f]/g, " ");
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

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

/** The payment's page as the server drew it, then its first read. */
async function show(first: Payment, locale: "fr" | "en" = "fr") {
  const result = renderPage(<PaymentView order={order} payment={first} />, locale);
  await wait(0);
  return result;
}

beforeEach(() => {
  for (const mock of [push, refresh, toast.error, toast.success, fetchMock]) mock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("« Payer avec » when the number is Orange’s (story 08-02)", () => {
  const openSheet = async (phone = "+237690000000", locale: "fr" | "en" = "fr") => {
    renderPage(<PayOrder order={{ ...order, handover: { recipientPhone: phone } } as unknown as Order} />, locale);
    fireEvent.click(screen.getByRole("button", { name: locale === "fr" ? /^Payer/ : /^Pay/ }));
    return within(await screen.findByRole("dialog"));
  };
  const radio = (dialog: ReturnType<typeof within>, name: RegExp) => dialog.getByRole("radio", { name });
  const payButton = (dialog: ReturnType<typeof within>) => dialog.getByRole("button", { name: /^Payer|^Pay/ });
  const type = (dialog: ReturnType<typeof within>, value: string) => fireEvent.change(dialog.getByLabelText(/Numéro qui paie|Paying number/), { target: { value } });

  it("criterion 1: Orange prefilled and selected, the notice and the box; « Payer » disabled until ticked, then sends the consent", async () => {
    fetchMock.mockResolvedValue(json(payment(), 202));
    const dialog = await openSheet();
    expect(dialog.getByLabelText("Numéro qui paie")).toHaveValue("+237 6 90 00 00 00");
    expect(radio(dialog, /Orange Money/)).toBeChecked();
    expect(radio(dialog, /Orange Money.*code à composer, valable 3 minutes/)).toBeEnabled();
    expect(radio(dialog, /MTN Mobile Money/)).toBeDisabled();
    expect(dialog.getByText("L’opérateur suit le numéro.")).toBeInTheDocument();
    expect(dialog.getByText(/Préparez le téléphone du numéro qui paie\. Vous aurez 3 minutes pour composer un code et valider\. Passé ce délai, vous devrez peut-être commander de nouveau\./)).toBeInTheDocument();
    const box = dialog.getByRole("checkbox");
    // Review P3-13: the phone that must dial is named, it may not be this one.
    expect(box).toHaveAccessibleName(/^J’ai lu et j’accepte : je compose le code dans les 3 minutes sur le téléphone du \+237\s6\s90\s00\s00\s00\.$/);
    expect(box).not.toBeChecked();
    expect(payButton(dialog)).toBeDisabled();
    fireEvent.submit(document.querySelector("form[data-slot=pay-order]")!);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(box);
    expect(payButton(dialog)).toBeEnabled();
    fireEvent.click(payButton(dialog));
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith(`/orders/${REF}/pay`));
    expect(JSON.parse(fetchMock.mock.calls[0]![1]!.body as string)).toEqual({ operator: "ORANGE", msisdn: "690000000", consent: true });
  });

  it("an MTN number: MTN selected, Orange disabled, no box, no consent sent", async () => {
    fetchMock.mockResolvedValue(json(payment({ operator: "MTN", dial: null }), 202));
    const dialog = await openSheet("+237671731430");
    expect(radio(dialog, /MTN Mobile Money/)).toBeChecked();
    expect(radio(dialog, /Orange Money/)).toBeDisabled();
    expect(dialog.queryByRole("checkbox")).toBeNull();
    fireEvent.click(payButton(dialog));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0]![1]!.body as string)).toEqual({ operator: "MTN", msisdn: "671731430" });
  });

  it("an empty or unknown number leaves both free; the box is unticked again when the operator changes", async () => {
    const dialog = await openSheet("");
    for (const name of [/MTN Mobile Money/, /Orange Money/]) expect(radio(dialog, name)).toBeEnabled();
    expect(radio(dialog, /MTN Mobile Money/)).toBeChecked();
    type(dialog, "620 12 34 56");
    fireEvent.click(radio(dialog, /Orange Money/));
    fireEvent.click(dialog.getByRole("checkbox"));
    expect(payButton(dialog)).toBeEnabled();
    fireEvent.click(radio(dialog, /MTN Mobile Money/));
    expect(dialog.queryByRole("checkbox")).toBeNull();
    expect(payButton(dialog)).toBeEnabled();
    fireEvent.click(radio(dialog, /Orange Money/));
    expect(dialog.getByRole("checkbox")).not.toBeChecked();
    // A number that says MTN takes the choice over, and the consent with it.
    fireEvent.click(dialog.getByRole("checkbox"));
    type(dialog, "671 73 14 30");
    expect(radio(dialog, /MTN Mobile Money/)).toBeChecked();
    type(dialog, "690 00 00 00");
    expect(dialog.getByRole("checkbox")).not.toBeChecked();
  });

  it("the box names the number that must dial, and is unticked when the number changes", async () => {
    const dialog = await openSheet("");
    fireEvent.click(radio(dialog, /Orange Money/));
    const box = () => dialog.getByRole("checkbox");
    expect(box()).toHaveAccessibleName("J’ai lu et j’accepte : je compose le code dans les 3 minutes sur le téléphone du numéro qui paie.");
    type(dialog, "690 00 00 00");
    fireEvent.click(box());
    // The same number written otherwise is the same number.
    type(dialog, "+237 690000000");
    expect(box()).toBeChecked();
    type(dialog, "699 00 00 00");
    expect(box()).not.toBeChecked();
    expect(box()).toHaveAccessibleName(/6\s99\s00\s00\s00\.$/);
    // Never cut across two lines, where it is misread.
    expect(dialog.getByText(/^J’ai lu/).textContent).toContain("+237\u00a06\u00a099\u00a000\u00a000\u00a000.");
  });

  it("« Payer » without the box says what is missing under it and leads there, as « Aller » on the keyboard does", async () => {
    const dialog = await openSheet();
    const box = dialog.getByRole("checkbox");
    // Nothing is said before it is tried.
    expect(dialog.queryByRole("alert")).toBeNull();
    expect(payButton(dialog)).toBeDisabled();
    // A disabled button takes no pointer event: the tap lands on what holds it.
    fireEvent.click(payButton(dialog).parentElement!);
    expect(dialog.getByRole("alert")).toHaveTextContent("Cochez la case pour payer avec Orange Money.");
    expect(box).toHaveFocus();
    const field = dialog.getByLabelText("Numéro qui paie");
    field.focus();
    fireEvent.keyDown(field, { key: "Enter" });
    expect(box).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(box);
    expect(dialog.queryByRole("alert")).toBeNull();
  });

  it("the missing box is scrolled to once per try, and its alert goes when the number changes", async () => {
    const scroll = vi.fn();
    const before = Object.getOwnPropertyDescriptor(Element.prototype, "scrollIntoView");
    Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: scroll });
    try {
      const dialog = await openSheet();
      const tap = () => fireEvent.click(payButton(dialog).parentElement!);
      tap();
      expect(scroll).toHaveBeenCalledTimes(1);
      // A render that is no new try scrolls nothing.
      fireEvent.click(radio(dialog, /Orange Money/));
      expect(scroll).toHaveBeenCalledTimes(1);
      tap();
      expect(scroll).toHaveBeenCalledTimes(2);
      type(dialog, "+237 6 90 00 00 0");
      type(dialog, "+237 6 90 00 00 01");
      expect(dialog.queryByRole("alert")).toBeNull();
      expect(scroll).toHaveBeenCalledTimes(2);
    } finally {
      if (before) Object.defineProperty(Element.prototype, "scrollIntoView", before);
      else Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    }
  });

  it("an unknown number asks to choose the operator: nothing follows it", async () => {
    const dialog = await openSheet("");
    expect(dialog.getByText("L’opérateur suit le numéro.")).toBeInTheDocument();
    type(dialog, "620 12 34 56");
    expect(dialog.queryByText("L’opérateur suit le numéro.")).toBeNull();
    expect(dialog.getByText("Choisissez l’opérateur de ce numéro.")).toBeInTheDocument();
    type(dialog, "671 73 14 30");
    expect(dialog.getByText("L’opérateur suit le numéro.")).toBeInTheDocument();
  });

  it("retyping the number clears the field’s error", async () => {
    const dialog = await openSheet("");
    type(dialog, "222 12 34 56");
    fireEvent.click(payButton(dialog));
    expect(dialog.getByRole("alert")).toHaveTextContent("Numéro mobile camerounais attendu");
    type(dialog, "222 12 34 5");
    expect(dialog.queryByRole("alert")).toBeNull();
  });

  it.each(["fr", "en"] as const)("criterion 10: the sheet and its refusals say nothing of *126#, of a request received or of « soon » to an Orange payer (/%s)", async (locale) => {
    const all = locale === "fr" ? messages : (english as unknown as typeof messages);
    const forbidden = /126|reçu une demande|vous envoie une demande|sending a request|bientôt|coming soon/i;
    const dialog = await openSheet("+237690000000", locale);
    const sheet = screen.getByRole("dialog");
    expect(sheet.textContent).not.toMatch(forbidden);
    expect(Object.values(all.orders.refused).join(" ")).not.toMatch(forbidden);
    if (locale === "fr") return;
    expect(text(sheet)).not.toMatch(/votre|paiement|téléphone/i);
    expect(dialog.getByRole("checkbox")).toHaveAccessibleName(/^I have read and accept: I dial the code within 3 minutes on the phone of \+237\s6\s90\s00\s00\s00\.$/);
    fireEvent.click(payButton(dialog).parentElement!);
    expect(dialog.getByRole("alert")).toHaveTextContent("Tick the box to pay with Orange Money.");
    expect(dialog.getByText("The operator follows the number.")).toBeInTheDocument();
  });

  it("the consent refused by the API is said, in the reader’s words", async () => {
    fetchMock.mockResolvedValue(json({ error: { code: "PAYMENT_CONSENT_REQUIRED", message: "x" } }, 422));
    const dialog = await openSheet();
    fireEvent.click(dialog.getByRole("checkbox"));
    fireEvent.click(payButton(dialog));
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith("Cochez la case pour payer avec Orange Money."));
  });
});

describe("the Orange screens (story 08-02)", () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date("2026-12-15T10:00:00.000Z") }));

  it("ASKING: the number, no code, no countdown, and never that there is none", async () => {
    answers(payment({ dial: dial("ASKING") }));
    const { container, onError } = await show(payment({ dial: dial("ASKING") }));
    expect(title()).toBe("Nous demandons votre code à Orange Money.");
    expect(text(container)).toContain("Préparez le téléphone du +237 6 90 00 00 00. Le code s’affichera ici.");
    expect(text(container)).not.toMatch(/pas donné de code/);
    expect(screen.queryByRole("timer")).toBeNull();
    answers(payment());
    await wait(3_000);
    expect(title()).toBe("Composez ce code.");
    expect(onError).not.toHaveBeenCalled();
  });

  it("OPEN: the code, the amount, one countdown from the server’s seconds whatever the phone’s clock, the steps", async () => {
    vi.setSystemTime(new Date("1999-01-01T00:00:00.000Z"));
    answers(payment({ dial: dial("OPEN", 80) }));
    const { container, onError } = await show(payment({ dial: dial("OPEN", 80) }));
    expect(title()).toBe("Composez ce code.");
    expect(text(container)).toContain("Composez-le depuis le téléphone du +237 6 90 00 00 00, puis entrez votre code secret Orange Money.");
    expect(container.querySelector("[data-slot=dial-code]")).toHaveTextContent(CODE);
    expect(text(container)).toContain("Si Orange Money vous demande le montant, entrez exactement 14 000 F.");
    expect(screen.getAllByRole("timer")).toHaveLength(1);
    expect(screen.getByRole("timer")).toHaveTextContent("01:20");
    expect(screen.getByRole("timer")).toHaveAccessibleName("1 minute et 20 secondes restantes");
    expect(text(container)).toContain("pour composer et valider");
    expect(text(container)).toContain("Code reçu d’Orange Money");
    expect(text(container)).not.toContain("remis en rayon");
    expect(container.querySelector("[data-slot=hold-countdown]")).toBeNull();
    expect(onError).not.toHaveBeenCalled();
  });

  it("a page opened again from history does not show the old code before the API says it again", async () => {
    answers(payment({ state: "FAILED", failure: "REFUSED", dial: null }));
    const { container } = renderPage(<PaymentView order={order} payment={payment()} />);
    expect(container.textContent).not.toContain(CODE);
    expect(screen.queryByRole("timer")).toBeNull();
    await wait(0);
    expect(title()).toBe("Le paiement n’est pas passé.");
    expect(container.textContent).not.toContain(CODE);
  });

  it("back from the dialer: the payment is read at once, and the time left is right though the page froze", async () => {
    answers(payment({ dial: dial("OPEN", 180) }));
    await show(payment());
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    // The phone froze the page: the clock moved, no timer ran.
    vi.setSystemTime(new Date("2026-12-15T10:01:40.000Z"));
    const reads = fetchMock.mock.calls.length;
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    expect(fetchMock.mock.calls.length).toBe(reads + 1);
    await wait(1_000);
    expect(screen.getByRole("timer")).toHaveTextContent("01:19");
  });

  it("the countdown ends with no answer: the code goes, without waiting for the server", async () => {
    answers(payment({ dial: dial("OPEN", 5) }));
    const { container } = await show(payment());
    fetchMock.mockImplementation(async () => json({}, 500));
    await wait(6_000);
    expect(title()).toBe("Le temps pour composer le code est passé.");
    expect(container.textContent).not.toContain(CODE);
  });

  it("criterion 9: on an Android phone, « Composer » dials the checked code; « Copier le code » copies it", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36");
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    answers(payment());
    await show(payment());
    expect(screen.getByRole("link", { name: "Composer" })).toHaveAttribute("href", "tel:%23150*47*000000%23");
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Copier le code" })));
    expect(writeText).toHaveBeenCalledWith(CODE);
    expect(toast.success).toHaveBeenCalledWith("Code copié.");
    // Review P3-13: the paying number may be another phone or SIM than the one in hand.
    expect(screen.getByText(/« Composer » sert si le \+237\s6\s90\s00\s00\s00 est dans ce téléphone : choisissez sa SIM\./)).toBeInTheDocument();
  });

  it.each([
    ["an iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"],
    ["a computer", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/141.0 Safari/537.36"],
  ])("criterion 9: on %s, no « Composer »: the code is read and copied", async (_device, userAgent) => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
    answers(payment());
    const { container } = await show(payment());
    expect(screen.queryByRole("link", { name: "Composer" })).toBeNull();
    expect(container.textContent).not.toContain("« Composer »");
    expect(container.querySelector('a[href^="tel:"]')).toBeNull();
    expect(screen.getByRole("button", { name: "Copier le code" })).toBeInTheDocument();
    expect(container.querySelector("[data-slot=dial-code]")).toHaveTextContent(CODE);
  });

  it("criterion 2: paid once the job read it: « C’est payé. »", async () => {
    answers(payment());
    await show(payment());
    answers(payment({ state: "PAID", dial: null }));
    await wait(3_000);
    expect(title()).toContain("C’est payé.");
  });

  it("criterion 5: OVER says not to dial and what to do in each case, offers no second code, and stays past 5 minutes", async () => {
    answers(payment({ dial: dial("OVER") }));
    const { container } = await show(payment({ dial: dial("OVER") }));
    expect(title()).toBe("Le temps pour composer le code est passé.");
    expect(text(container)).toMatch(/Ne composez plus ce code\. Vous avez entré votre code secret \? Ne payez pas de nouveau, nous vérifions\. Sinon, rien n’a été débité : votre commande se termine à 11\sh\s15, et vous pourrez commander de nouveau ces livres\./);
    expect(screen.queryByRole("button", { name: /Payer|Réessayer/ })).toBeNull();
    expect(screen.queryByRole("timer")).toBeNull();
    expect(screen.getByRole("link", { name: "Voir la commande" })).toBeInTheDocument();
    await wait(5 * 60_000 + 3_000);
    const reads = fetchMock.mock.calls.length;
    expect(reads).toBeGreaterThan(95);
    // Past 5 minutes it reads every 30 s only, until the order has ended.
    await wait(60_000);
    expect(fetchMock.mock.calls.length).toBe(reads + 2);
    expect(title()).toBe("Le temps pour composer le code est passé.");
    expect(text(container)).not.toContain("Vérification en cours");
    answers(payment({ state: "PAID", dial: null }));
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Vérifier maintenant" })));
    expect(title()).toContain("C’est payé.");
  });

  it("criterion 7: NONE says there is no code, covers a request on the phone, and stays past 5 minutes", async () => {
    answers(payment({ dial: dial("NONE") }));
    const { container } = await show(payment({ dial: dial("NONE") }));
    expect(title()).toBe("Orange Money n’a pas donné de code utilisable.");
    expect(text(container)).toMatch(/Si une demande de 14 000 F arrive sur le téléphone du \+237 6 90 00 00 00, vous pouvez la valider\. Sinon, rien ne sera débité : votre commande se termine à 11\sh\s15/);
    expect(screen.getByRole("button", { name: "Vérifier maintenant" })).toBeInTheDocument();
    await wait(6 * 60_000);
    expect(title()).toBe("Orange Money n’a pas donné de code utilisable.");
  });

  it.each(["OVER", "NONE"] as const)("%s left open past 5 minutes: it says the order ended once it has, then stops reading", async (step) => {
    answers(payment({ dial: dial(step) }));
    const { container } = await show(payment({ dial: dial(step) }));
    await wait(6 * 60_000);
    answers(payment({ state: "CHECKING", orderEnded: true, dial: null }));
    await wait(30_000);
    expect(title()).toBe("Vérification en cours.");
    expect(text(container)).toContain("Ne validez plus rien sur votre téléphone.");
    expect(text(container)).not.toMatch(/vous pouvez la valider|votre commande se termine à/);
    const reads = fetchMock.mock.calls.length;
    await wait(5 * 60_000);
    expect(fetchMock.mock.calls.length).toBe(reads);
  });

  it.each([
    [401, "UNAUTHORIZED"],
    [404, "NOT_FOUND"],
  ])("a %i on the payment’s read ends the reading and refreshes the page", async (status, code) => {
    fetchMock.mockImplementation(async () => json({ error: { code } }, status));
    await show(payment({ dial: dial("NONE") }));
    expect(refresh).toHaveBeenCalledTimes(1);
    const reads = fetchMock.mock.calls.length;
    await wait(10 * 60_000);
    fireEvent(window, new Event("pageshow"));
    await wait(0);
    expect(fetchMock.mock.calls.length).toBe(reads);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("a 429 on the payment’s read is a lost answer: the reading goes on and says « C’est payé »", async () => {
    fetchMock.mockImplementation(async () => json({ error: { code: "RATE_LIMITED" } }, 429));
    await show(payment({ dial: dial("NONE") }));
    expect(refresh).not.toHaveBeenCalled();
    answers(payment({ state: "PAID", dial: null }));
    await wait(6_000);
    expect(title()).toContain("C’est payé.");
  });

  it("asking past 5 minutes: « Vérification en cours », with a way to check", async () => {
    answers(payment({ dial: dial("ASKING") }));
    await show(payment({ dial: dial("ASKING") }));
    await wait(5 * 60_000 + 3_000);
    expect(title()).toBe("Vérification en cours.");
    expect(screen.getByRole("button", { name: "Vérifier maintenant" })).toBeInTheDocument();
  });

  it("a reload while the code is open says it is reading, never that the code is being asked", async () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));
    const { container, onError } = await show(payment({ dial: { step: "OPEN", code: null, secondsLeft: null } }));
    expect(title()).toBe("Nous lisons votre paiement Orange Money.");
    expect(text(container)).not.toMatch(/Nous demandons votre code/);
    expect(screen.queryByRole("timer")).toBeNull();
    expect(onError).not.toHaveBeenCalled();
  });

  it("the page shown again from the browser’s memory (pageshow) reads at once", async () => {
    answers(payment());
    await show(payment());
    const reads = fetchMock.mock.calls.length;
    await act(async () => void window.dispatchEvent(new Event("pageshow")));
    expect(fetchMock.mock.calls.length).toBe(reads + 1);
  });

  it("no clipboard: « Copier le code » selects the code, to be copied by hand", async () => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn(async () => Promise.reject(new Error("denied"))) }, configurable: true });
    answers(payment());
    await show(payment());
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Copier le code" })));
    expect(window.getSelection()?.toString()).toBe(CODE);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("the code stays on one line, in a scroll area if it is longer than the screen", async () => {
    answers(payment({ dial: { step: "OPEN", code: "#150*47*123456789012345678#", secondsLeft: 180 } }));
    const { container } = await show(payment());
    const code = container.querySelector("[data-slot=dial-code]")!;
    expect(code).toHaveClass("whitespace-nowrap");
    expect(code).not.toHaveClass("break-all");
    expect(code.closest("[data-slot=scroll-area]")).not.toBeNull();
  });

  it("criterion 6: the order ended: without the secret code nothing was charged, these books can be ordered again", async () => {
    const ended = payment({ state: "CHECKING", orderEnded: true, dial: null });
    const { container } = await show(ended);
    expect(text(container)).toContain("Ne validez plus rien sur votre téléphone. Vous avez déjà entré votre code secret ? Ne payez pas de nouveau : si l’argent nous arrive, il sera à vous rembourser. Sinon, rien n’a été débité : vous pouvez commander de nouveau ces livres.");
  });

  it("a payment answered by Orange while the page waited for MTN shows the Orange screen", async () => {
    answers(payment());
    renderPage(<PaymentView order={order} payment={payment({ operator: "MTN", dial: null })} />);
    expect(title()).toBe("Confirmez sur votre téléphone.");
    await wait(3_000);
    await wait(0);
    expect(title()).toBe("Composez ce code.");
  });

  it("« Réessayer » counts the time from when it was sent, not from its late answer", async () => {
    vi.useRealTimers();
    let now = Date.parse("2026-12-15T10:00:00.000Z");
    vi.spyOn(Date, "now").mockImplementation(() => now);
    fetchMock.mockImplementation((_url, init) => {
      if (init?.method !== "POST") return new Promise<Response>(() => {});
      // The provider took 20 s to answer.
      now += 20_000;
      return Promise.resolve(json(payment(), 202));
    });
    renderPage(<PaymentView order={order} payment={payment({ state: "FAILED", failure: "REFUSED", dial: null })} />);
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("checkbox"));
    fireEvent.click(dialog.getByRole("button", { name: /^Payer/ }));
    expect(await screen.findByRole("timer")).toHaveTextContent("02:40");
  });

  it.each(["fr", "en"] as const)("criterion 10: no Orange screen speaks of a request received, of *126# or of « soon » (/%s)", async (locale) => {
    const screens: Partial<Payment>[] = [
      ...(["ASKING", "OPEN", "OVER", "NONE"] as const).map((step) => ({ dial: dial(step) })),
      { state: "CHECKING", orderEnded: true, dial: null },
      { state: "FAILED", failure: "REFUSED", dial: null },
      { state: "PAID", dial: null },
    ];
    for (const over of screens) {
      answers(payment(over));
      const { container, onError, unmount } = await show(payment(over), locale);
      expect(onError).not.toHaveBeenCalled();
      expect(container.textContent).not.toMatch(/126|reçu une demande|vous envoie une demande|sending a request|bientôt|coming soon/i);
      if (locale === "en") expect(text(container)).not.toMatch(/votre|paiement|composer/i);
      unmount();
    }
  });
});
