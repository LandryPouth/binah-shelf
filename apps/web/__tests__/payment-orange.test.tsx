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
const payment = (over: Partial<Payment> = {}): Payment => ({ paymentId: "p1", state: "WAITING_PHONE", failure: null, operator: "ORANGE", msisdn: "690000000", amountXaf: 14_000, orderEnded: false, dial: dial("OPEN"), ...over });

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
    const box = dialog.getByRole("checkbox", { name: "J’ai lu et j’accepte : je compose le code sur mon téléphone dans les 3 minutes." });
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
  });

  it.each([
    ["an iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"],
    ["a computer", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/141.0 Safari/537.36"],
  ])("criterion 9: on %s, no « Composer »: the code is read and copied", async (_device, userAgent) => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
    answers(payment());
    const { container } = await show(payment());
    expect(screen.queryByRole("link", { name: "Composer" })).toBeNull();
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
    await wait(60_000);
    expect(fetchMock.mock.calls.length).toBe(reads);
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
