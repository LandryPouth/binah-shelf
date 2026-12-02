import { normalizeCameroonPhone } from "@binah/shared";
import { fetchWithSession } from "./session-client";

/**
 * The browser side of the WhatsApp code (story 03-02), through the site's own origin
 * (`/api/v1/*`): the API reads the account from its httpOnly cookies. The browser never
 * receives a code, a code's hash or a full number back: only the masked number.
 */

/** `id`: this send, which the code step then follows (story 03-06). */
export type CodeSent = { ok: true; id: string; phoneMasked: string; expiresAt: string; resendAfter: string };

/** Keys of `phoneCode.errors` in fr.json. */
export type RequestError =
  | "phoneInvalid"
  | "notOnWhatsApp"
  | "phoneRefused"
  | "tooManyCodes"
  | "numberTooManyCodes"
  | "emailNotConfirmed"
  | "resendTooSoon"
  | "providerDown"
  | "rateLimited"
  | "signedOut"
  | "failed";

export type RequestOutcome = CodeSent | { ok: false; error: RequestError; retryAfter?: number };

export type CheckOutcome =
  | { ok: true; phoneMasked: string }
  | { ok: false; error: "wrong"; attemptsLeft: number }
  | { ok: false; error: "dead" | "rateLimited" | "signedOut" | "failed" };

type ErrorBody = { error?: { code?: string; details?: { retryAfter?: unknown; attemptsLeft?: unknown } } };

async function post(path: string, body: unknown, send: typeof fetch): Promise<Response | null> {
  try {
    return await fetchWithSession(
      path,
      {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
      send,
    );
  } catch {
    return null;
  }
}

const errorBody = async (res: Response) => ((await res.json().catch(() => ({}))) as ErrorBody).error;
const seconds = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.ceil(value) : undefined);

/** Asks a code for `phone` (checked here first, decided by the API). */
export async function requestCode(phone: string, send: typeof fetch = fetch): Promise<RequestOutcome> {
  const phoneE164 = normalizeCameroonPhone(phone);
  if (!phoneE164) return { ok: false, error: "phoneInvalid" };
  const res = await post("/api/v1/phone-verifications", { phone: phoneE164 }, send);
  if (!res) return { ok: false, error: "failed" };
  if (res.ok) {
    const body = (await res.json().catch(() => null)) as Omit<CodeSent, "ok"> | null;
    return body ? { ok: true, ...body } : { ok: false, error: "failed" };
  }
  if (res.status === 401) return { ok: false, error: "signedOut" };
  const error = await errorBody(res);
  switch (error?.code) {
    case "INVALID_PHONE":
      return { ok: false, error: "phoneInvalid" };
    case "PHONE_NOT_ON_WHATSAPP":
      return { ok: false, error: "notOnWhatsApp" };
    case "PHONE_REFUSED":
      return { ok: false, error: "phoneRefused" };
    case "TOO_MANY_CODES":
      return { ok: false, error: "tooManyCodes", retryAfter: seconds(error.details?.retryAfter) };
    case "NUMBER_TOO_MANY_CODES":
      return { ok: false, error: "numberTooManyCodes", retryAfter: seconds(error.details?.retryAfter) };
    case "EMAIL_NOT_CONFIRMED":
      return { ok: false, error: "emailNotConfirmed" };
    case "RESEND_TOO_SOON":
      return { ok: false, error: "resendTooSoon", retryAfter: seconds(error.details?.retryAfter) };
    case "PHONE_PROVIDER_UNAVAILABLE":
      return { ok: false, error: "providerDown" };
    default:
      return { ok: false, error: res.status === 429 ? "rateLimited" : "failed" };
  }
}

/** Checks the six digits against the account's live code. */
export async function checkCode(code: string, send: typeof fetch = fetch): Promise<CheckOutcome> {
  const res = await post("/api/v1/phone-verifications/check", { code }, send);
  if (!res) return { ok: false, error: "failed" };
  if (res.ok) {
    const body = (await res.json().catch(() => null)) as { phoneMasked?: string } | null;
    return { ok: true, phoneMasked: body?.phoneMasked ?? "" };
  }
  if (res.status === 401) return { ok: false, error: "signedOut" };
  if (res.status === 410) return { ok: false, error: "dead" };
  const error = await errorBody(res);
  if (error?.code === "CODE_INVALID") {
    const left = error.details?.attemptsLeft;
    return { ok: false, error: "wrong", attemptsLeft: typeof left === "number" && left >= 0 ? left : 0 };
  }
  return { ok: false, error: res.status === 429 ? "rateLimited" : "failed" };
}

export type CallbackOutcome =
  | { ok: true; replaced: boolean }
  | { ok: false; error: "phoneInvalid" | "callbackNotNeeded" | "emailNotConfirmed" | "signedOut" | "failed" };

/**
 * « Être rappelé par l'équipe » on `phone`: only after WhatsApp failed for that number; another
 * number the same day replaces the first request (`replaced`).
 */
export async function requestCallback(phone: string, send: typeof fetch = fetch): Promise<CallbackOutcome> {
  const phoneE164 = normalizeCameroonPhone(phone);
  if (!phoneE164) return { ok: false, error: "phoneInvalid" };
  const res = await post("/api/v1/phone-verifications/callback", { phone: phoneE164 }, send);
  if (!res) return { ok: false, error: "failed" };
  if (res.ok) {
    const body = (await res.json().catch(() => null)) as { replaced?: unknown } | null;
    return { ok: true, replaced: body?.replaced === true };
  }
  if (res.status === 401) return { ok: false, error: "signedOut" };
  const code = (await errorBody(res))?.code;
  if (code === "CALLBACK_NOT_NEEDED") return { ok: false, error: "callbackNotNeeded" };
  if (code === "EMAIL_NOT_CONFIRMED") return { ok: false, error: "emailNotConfirmed" };
  return { ok: false, error: "failed" };
}

/** What WhatsApp said of a sent code (story 03-06), as the code step shows it. */
export type Delivery = "pending" | "delivered" | "noWhatsApp" | "undelivered";

/** How often and how long the code step asks after a send: every 3 s for 60 s. */
export const DELIVERY_POLL = { everyMs: 3_000, forMs: 60_000 } as const;

/**
 * `GET /v1/phone-verifications/current?id=<send>` (that send only, not the account's latest
 * code; aborted with `signal` when the step stops asking) → the step's state: delivered or read → « Remis sur
 * WhatsApp ✓ »; failed for lack of WhatsApp → the « Ce numéro n'a pas WhatsApp » state; failed
 * otherwise → « WhatsApp n'a pas pu remettre le code »; anything else (sent, no answer, an error)
 * → still pending, asked again at the next tick.
 */
export async function deliveryOfCurrentCode(id: string, signal?: AbortSignal, send: typeof fetch = fetch): Promise<Delivery> {
  let res: Response;
  try {
    const path = `/api/v1/phone-verifications/current?id=${encodeURIComponent(id)}`;
    res = await fetchWithSession(path, { credentials: "same-origin", signal }, send);
  } catch {
    return "pending";
  }
  if (!res.ok) return "pending";
  const body = (await res.json().catch(() => null)) as { deliveryStatus?: unknown; deliveryError?: unknown } | null;
  switch (body?.deliveryStatus) {
    case "DELIVERED":
    case "READ":
      return "delivered";
    case "FAILED":
      return body.deliveryError === "NOT_ON_WHATSAPP" ? "noWhatsApp" : "undelivered";
    default:
      return "pending";
  }
}
