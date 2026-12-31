import type { PayoutNumberView } from "@binah/openapi-client";
import { type ApiFailure, readApiFailure } from "./api-errors";
import { fetchWithSession } from "./session-client";

/**
 * « Réglages » › Versements in the browser (story 08-05): the writes through the site's own origin.
 * The API reads the shop from the session's cookies, checks the code and the holder, and decides
 * what the number may do; nothing here does.
 */
export type PayoutResult = { ok: true; payout: PayoutNumberView } | { ok: false; failure: ApiFailure };

async function call(path: string, init: RequestInit, send: typeof fetch): Promise<PayoutResult> {
  let res: Response;
  try {
    res = await fetchWithSession(`/api/v1/seller/payout-number${path}`, { credentials: "same-origin", ...init }, send);
  } catch {
    return { ok: false, failure: {} };
  }
  const json: unknown = await res.json().catch(() => null);
  if (res.ok && json) return { ok: true, payout: json as PayoutNumberView };
  return { ok: false, failure: readApiFailure(json, res.status) };
}

const post = (path: string, body: unknown, send: typeof fetch) =>
  call(path, { method: "POST", ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) }, send);

const of = (id: string) => `/${encodeURIComponent(id)}`;

export function readPayoutNumber(send: typeof fetch = fetch): Promise<PayoutResult> {
  return call("", { method: "GET", cache: "no-store" }, send);
}

/** `current`: the account's password; null for an account without one (a recent social sign-in is asked instead). */
export function submitPayoutNumber(phone: string, current: string | null, send: typeof fetch = fetch): Promise<PayoutResult> {
  return post("", { phone, ...(current !== null && { current }) }, send);
}

export function resendPayoutCode(id: string, send: typeof fetch = fetch): Promise<PayoutResult> {
  return post(`${of(id)}/code`, undefined, send);
}

export function verifyPayoutCode(id: string, code: string, send: typeof fetch = fetch): Promise<PayoutResult> {
  return post(`${of(id)}/verification`, { code }, send);
}

export function answerPayoutHolder(id: string, confirm: boolean, send: typeof fetch = fetch): Promise<PayoutResult> {
  return post(`${of(id)}/answer`, { confirm }, send);
}

export function cancelPayoutNumber(id: string, send: typeof fetch = fetch): Promise<PayoutResult> {
  return post(`${of(id)}/cancel`, undefined, send);
}
