import type { ApiClient, Payment } from "@binah/openapi-client";
import { formatCameroonPhone, normalizeCameroonPhone } from "@binah/shared";
import { routes } from "./navigation";
import { fetchWithSession } from "./session-client";

/**
 * The page asks where the payment stands every 3 s: 3 minutes at most with MTN, then says
 * « Vérification en cours » (story 08-01); 5 with Orange, the 3 to dial and the job's read (08-02).
 */
export const PAYMENT_POLL_MS = 3_000;
/** Orange past its 5 minutes: read on, slowly, until the API says the wait is over (no phone clock in it). */
export const PAYMENT_SLOW_POLL_MS = 30_000;
export const PAYMENT_POLL_FOR_MS: Record<Payment["operator"], number> = { MTN: 3 * 60_000, ORANGE: 5 * 60_000 };

/**
 * The payment as a server page may pass it down: what a server renders is serialised in the page,
 * and kept with it, so it never holds the code to dial, its time, nor a wait's (story 08-11). The
 * browser reads them itself.
 */
export function withoutCode(payment: Payment): Payment {
  const { dial, duplicate } = payment;
  if (!dial && !duplicate) return payment;
  return {
    ...payment,
    dial: dial && { ...dial, code: null, secondsLeft: null },
    // « No time left » (0), for this number or an Orange one, stays true however long the page is kept: the only counts it may hold.
    duplicate: duplicate && { ...duplicate, secondsLeft: null, holdSecondsLeft: null, askSecondsLeft: duplicate.askSecondsLeft === 0 ? 0 : null, orangeSecondsLeft: duplicate.orangeSecondsLeft === 0 ? 0 : null },
  };
}

/**
 * The same payment once its answer, asked at `at`, is known out of date (story 08-11): a count that
 * had ended by now is kept at 0, which stays true.
 */
export function outOfDate(payment: Payment, at: number | null): Payment {
  const { duplicate } = payment;
  if (!duplicate || at === null) return payment;
  const kept = (left: number | null) => (left !== null && at + left * 1000 <= Date.now() ? 0 : left);
  return { ...payment, duplicate: { ...duplicate, askSecondsLeft: kept(duplicate.askSecondsLeft), orangeSecondsLeft: kept(duplicate.orangeSecondsLeft) } };
}

/** A paying number as the screens write it, never cut across two lines: a half number is misread. */
export const unbroken = (msisdn: string) => formatCameroonPhone(`+237${msisdn}`).replaceAll(" ", "\u00a0");

/** `/orders/BNH-…/pay`: the payment under way. */
export const paymentHref = (ref: string) => `${routes.orders}/${encodeURIComponent(ref)}/pay`;

/** The payment as its page reads it: none asked yet (or not the visitor's order), or signed out meanwhile. */
export type PaymentRead = { kind: "payment"; payment: Payment } | { kind: "none" } | { kind: "signedOut" };

/** `GET /v1/orders/{ref}/payments/current` through a client that speaks for the visitor. Throws when the API fails. */
export async function readPayment(client: ApiClient, ref: string): Promise<PaymentRead> {
  const { data, response } = await client.GET("/v1/orders/{ref}/payments/current", { params: { path: { ref } }, cache: "no-store" });
  if (response.status === 401) return { kind: "signedOut" };
  if (response.status === 404 || response.status === 400) return { kind: "none" };
  if (!data) throw new Error(`GET /v1/orders/{ref}/payments/current failed with status ${response.status}`);
  return { kind: "payment", payment: data };
}

/**
 * The same for the order's page: the order still shows when its payment cannot be read, and the page
 * claims nothing about it (`unread`).
 */
export async function readPaymentOrUnread(client: ApiClient, ref: string): Promise<PaymentRead | { kind: "unread" }> {
  try {
    return await readPayment(client, ref);
  } catch {
    return { kind: "unread" };
  }
}

/** Money may be moving, or is owed back: neither a second payment, nor a cancel, nor the books back in the cart. */
export const holdsMoney = (payment: Payment | null): payment is Payment => payment !== null && ["WAITING_PHONE", "CHECKING", "REFUND_DUE"].includes(payment.state);

/** The paying number as the API takes it (9 digits from 6), or null: a landline cannot pay. */
export function payingNumber(typed: string): string | null {
  const phone = normalizeCameroonPhone(typed)?.slice(4);
  return phone?.startsWith("6") ? phone : null;
}

/** Another order of the reader's with the same request (story 08-11), as the API names it and takes it back. */
export type OtherRequest = NonNullable<NonNullable<Payment["duplicate"]>["other"]>;

/**
 * Why a request identical to an earlier one was not sent (story 08-11). `here`: this order's own refusal,
 * the payment page says it. `payableAfterWait`: the reservation still leaves time to pay once the wait is over.
 * `orangeSecondsLeft`: how long another number may still be an Orange one.
 */
export type DuplicateRefusal = { here: boolean; secondsLeft: number | null; other: OtherRequest | null; payableAfterWait: boolean; orangeSecondsLeft: number | null };

export type PaymentAnswer =
  | { ok: true; payment: Payment }
  | { ok: false; error: "signedOut" | "rateLimited" | "numberLimited" | "failed" }
  /** A 4xx of ours, by its code (`ORDER_NOT_PAYABLE`…). `duplicate`: the two 409 of story 08-11. */
  | { ok: false; error: "refused"; code: string; duplicate?: DuplicateRefusal };

const DUPLICATE_CODES = ["PAYMENT_DUPLICATE_WAIT", "PAYMENT_DUPLICATE_CONFIRM"];

/** The `details` of a duplicate 409. With no other order to name, or unreadable: `here`, the page then says what is known. */
function duplicateRefusal(details: unknown): DuplicateRefusal {
  const read = (details ?? {}) as { here?: unknown; secondsLeft?: unknown; payableAfterWait?: unknown; orangeSecondsLeft?: unknown; other?: { orderRef?: unknown; state?: unknown } | null };
  const { orderRef, state } = read.other ?? {};
  const other = typeof orderRef === "string" && (state === "OPEN" || state === "RECEIVED") ? { orderRef, state: state as OtherRequest["state"] } : null;
  // Unsaid, no wait is promised.
  return { here: read.here !== false || other === null, secondsLeft: typeof read.secondsLeft === "number" ? read.secondsLeft : null, other, payableAfterWait: read.payableAfterWait === true, orangeSecondsLeft: typeof read.orangeSecondsLeft === "number" ? read.orangeSecondsLeft : null };
}

/** Whether a 429 is about the paying number (`details.limit`), not the reader's own tries: another number still works. */
async function aboutNumber(res: Response): Promise<boolean> {
  const body = (await res.json().catch(() => null)) as { error?: { details?: { limit?: unknown } } } | null;
  return body?.error?.details?.limit === "payingNumber";
}

async function call(path: string, init: RequestInit, send: typeof fetch): Promise<PaymentAnswer> {
  try {
    const res = await fetchWithSession(path, { credentials: "same-origin", cache: "no-store", ...init }, send);
    if (res.status === 401) return { ok: false, error: "signedOut" };
    if (res.status === 429) return { ok: false, error: (await aboutNumber(res)) ? "numberLimited" : "rateLimited" };
    const body = (await res.json()) as Payment & { error?: { code?: unknown; details?: unknown } };
    if (res.ok) return { ok: true, payment: body };
    const code = body.error?.code;
    if (res.status >= 500 || typeof code !== "string") return { ok: false, error: "failed" };
    return { ok: false, error: "refused", code, ...(DUPLICATE_CODES.includes(code) ? { duplicate: duplicateRefusal(body.error?.details) } : {}) };
  } catch {
    // The network, or an answer that is not JSON.
    return { ok: false, error: "failed" };
  }
}

/**
 * `consent`: the box ticked by an Orange payer (story 08-02); not sent for MTN. `confirmDuplicate`,
 * `confirmOther`: « Payer quand même », with the other order as it was shown (story 08-11).
 */
export type PayBy = { operator: Payment["operator"]; msisdn: string; consent?: boolean; confirmDuplicate?: boolean; confirmOther?: OtherRequest };

/** « Payer »: `POST /v1/orders/{ref}/payments`. Sent twice, the API answers the same payment and asks once. */
export function payOrder(ref: string, by: PayBy, send: typeof fetch = fetch): Promise<PaymentAnswer> {
  return call(
    `/api/v1/orders/${encodeURIComponent(ref)}/payments`,
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(by) },
    send,
  );
}

/**
 * After a « Payer » whose answer was lost or came too late: the API may have asked the phone all the
 * same. The payment to follow, or null when nothing says so (which does not say nothing was asked).
 * `retry`: a refusal read now may be the one before, so it says nothing of this call; a duplicate one
 * holds a wait the reader must see (story 08-11).
 */
export async function paymentAfterLostAnswer(ref: string, retry: boolean, send: typeof fetch = fetch): Promise<Payment | null> {
  const answer = await fetchPayment(ref, send);
  return answer.ok && !(retry && answer.payment.state === "FAILED" && !answer.payment.duplicate) ? answer.payment : null;
}

/** Where the payment stands now, from the browser. */
export function fetchPayment(ref: string, send: typeof fetch = fetch): Promise<PaymentAnswer> {
  return call(`/api/v1/orders/${encodeURIComponent(ref)}/payments/current`, {}, send);
}
