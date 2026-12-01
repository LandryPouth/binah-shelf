import { ACCOUNT_RULES } from "@binah/shared";
import { fetchWithSession, refreshSession } from "./session-client";

/**
 * The browser side of « Mon compte » (story 02-06). Everything goes through the site's own
 * origin (`/api/v1/*`): the API reads the session from its httpOnly cookies, never from
 * an id sent here.
 */

/** Keys of `myAccount.errors` in fr.json. */
export type AccountError =
  | "nameMissing"
  | "nameLong"
  | "passwordMissing"
  | "passwordShort"
  | "passwordLong"
  | "wrongPassword"
  | "confirmation"
  | "gone"
  | "rateLimited"
  | "failed";

export type AccountOutcome = { ok: true } | { ok: false; error: AccountError };

/** The word the reader types to delete their account. */
export const DELETE_WORD = "SUPPRIMER";

type ApiErrorBody = { error?: { code?: string } };

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  credentials: "same-origin",
  headers: body === undefined ? undefined : { "content-type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

async function send(path: string, init: RequestInit, fetcher: typeof fetch): Promise<Response | null> {
  try {
    return await fetchWithSession(path, init, fetcher);
  } catch {
    return null;
  }
}

async function outcome(res: Response | null): Promise<AccountOutcome> {
  if (!res) return { ok: false, error: "failed" };
  if (res.ok) return { ok: true };
  if (res.status === 429) return { ok: false, error: "rateLimited" };
  if (res.status === 404) return { ok: false, error: "gone" };
  const body = (await res.json().catch(() => ({}))) as ApiErrorBody;
  if (body.error?.code === "INVALID_CREDENTIALS") return { ok: false, error: "wrongPassword" };
  return { ok: false, error: "failed" };
}

/** The name rule of sign-up: trimmed, 1 to 80 characters. */
export function checkName(name: string): AccountError | null {
  const trimmed = name.trim();
  if (!trimmed) return "nameMissing";
  if (Array.from(trimmed).length > ACCOUNT_RULES.nameMax) return "nameLong";
  return null;
}

export async function rename(name: string, fetcher: typeof fetch = fetch): Promise<AccountOutcome> {
  const invalid = checkName(name);
  if (invalid) return { ok: false, error: invalid };
  return outcome(await send("/api/v1/me", json("PATCH", { name: name.trim() }), fetcher));
}

/**
 * A new password; `current` is left out for an account that has none yet (Google or
 * Facebook). Under `/api/v1/auth`, so the access token is renewed by hand on a 401.
 */
export async function changePassword(
  current: string | null,
  next: string,
  fetcher: typeof fetch = fetch,
): Promise<AccountOutcome> {
  if (current !== null && !current) return { ok: false, error: "passwordMissing" };
  if (next.length < ACCOUNT_RULES.passwordMin) return { ok: false, error: "passwordShort" };
  if (next.length > ACCOUNT_RULES.passwordMax) return { ok: false, error: "passwordLong" };
  const init = json("POST", current === null ? { new: next } : { current, new: next });
  const path = "/api/v1/auth/password/change";
  let res = await send(path, init, fetcher);
  if (res?.status === 401 && (await refreshSession(fetcher))) res = await send(path, init, fetcher);
  return outcome(res);
}

export async function signOutDevice(id: string, fetcher: typeof fetch = fetch): Promise<AccountOutcome> {
  return outcome(await send(`/api/v1/me/sessions/${encodeURIComponent(id)}`, json("DELETE"), fetcher));
}

export async function signOutOthers(fetcher: typeof fetch = fetch): Promise<AccountOutcome> {
  return outcome(await send("/api/v1/me/sessions/revoke-others", json("POST"), fetcher));
}

export async function deleteAccount(confirmation: string, fetcher: typeof fetch = fetch): Promise<AccountOutcome> {
  if (confirmation.trim() !== DELETE_WORD) return { ok: false, error: "confirmation" };
  return outcome(await send("/api/v1/me", json("DELETE", { confirmation: DELETE_WORD }), fetcher));
}
