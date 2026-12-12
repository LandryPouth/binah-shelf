import { signupSchema } from "@binah/shared";
import { checkNewPassword } from "./account-emails-client";
import type { Locale } from "./locale";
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
  | "reauth"
  | "signedOut"
  | "gone"
  | "rateLimited"
  | "failed";

export type AccountOutcome = { ok: true } | { ok: false; error: AccountError };

/** A password change also says whether this device is still signed in (its cookies renewed) or was signed out. */
export type PasswordOutcome = { ok: true; staysSignedIn: boolean } | { ok: false; error: AccountError };

/** The word the reader types to delete their account. */
export const DELETE_WORD = "SUPPRIMER";

type ApiErrorBody = { error?: { code?: string } };

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  credentials: "same-origin",
  headers: body === undefined ? undefined : { "content-type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});

/**
 * A call with the session: a 401 the browser cannot renew is « signedOut » (the page then
 * sends the reader to sign in), a network failure `null`. Calls under `/api/v1/auth` are not
 * renewed by `fetchWithSession` (the refresh cookie's path): they get the one renewal here.
 */
async function send(path: string, init: RequestInit, fetcher: typeof fetch): Promise<Response | "signedOut" | null> {
  try {
    let res = await fetchWithSession(path, init, fetcher);
    if (res.status === 401 && path.startsWith("/api/v1/auth/") && (await refreshSession(fetcher))) res = await fetchWithSession(path, init, fetcher);
    return res.status === 401 ? "signedOut" : res;
  } catch {
    return null;
  }
}

async function outcome(res: Response | "signedOut" | null): Promise<AccountOutcome> {
  if (!res) return { ok: false, error: "failed" };
  if (res === "signedOut") return { ok: false, error: "signedOut" };
  if (res.ok) return { ok: true };
  if (res.status === 429) return { ok: false, error: "rateLimited" };
  if (res.status === 404) return { ok: false, error: "gone" };
  const body = (await res.json().catch(() => ({}))) as ApiErrorBody;
  if (body.error?.code === "INVALID_CREDENTIALS") return { ok: false, error: "wrongPassword" };
  if (body.error?.code === "REAUTH_REQUIRED") return { ok: false, error: "reauth" };
  return { ok: false, error: "failed" };
}

/** The name rule of sign-up (`signupSchema`): trimmed, 1 to 80 characters. */
export function checkName(name: string): AccountError | null {
  if (!name.trim()) return "nameMissing";
  return signupSchema.shape.name.safeParse(name).success ? null : "nameLong";
}

export async function rename(name: string, fetcher: typeof fetch = fetch): Promise<AccountOutcome> {
  const invalid = checkName(name);
  if (invalid) return { ok: false, error: invalid };
  return outcome(await send("/api/v1/me", json("PATCH", { name: name.trim() }), fetcher));
}

/**
 * A new password; `current` is null for an account that has none yet (Google or
 * Facebook), which the API accepts only within 10 minutes of signing in (« reauth »).
 */
export async function changePassword(
  current: string | null,
  next: string,
  fetcher: typeof fetch = fetch,
  locale?: Locale,
): Promise<PasswordOutcome> {
  if (current !== null && !current) return { ok: false, error: "passwordMissing" };
  const invalid = checkNewPassword(next);
  if (invalid === "passwordShort" || invalid === "passwordLong") return { ok: false, error: invalid };
  // The page's language: an account without one hears it in the email (story 12-02, review round 2).
  const init = json("POST", { ...(current === null ? {} : { current }), new: next, ...(locale && { locale }) });
  const res = await send("/api/v1/auth/password/change", init, fetcher);
  if (res instanceof Response && res.ok) {
    const body = (await res.json().catch(() => ({}))) as { staysSignedIn?: unknown };
    return { ok: true, staysSignedIn: body.staysSignedIn === true };
  }
  const failed = await outcome(res);
  return failed.ok ? { ok: false, error: "failed" } : failed;
}

export async function signOutDevice(id: string, fetcher: typeof fetch = fetch): Promise<AccountOutcome> {
  return outcome(await send(`/api/v1/me/sessions/${encodeURIComponent(id)}`, json("DELETE"), fetcher));
}

export async function signOutOthers(fetcher: typeof fetch = fetch): Promise<AccountOutcome> {
  return outcome(await send("/api/v1/me/sessions/revoke-others", json("POST"), fetcher));
}

/**
 * Deletes the account: « SUPPRIMER » typed, and the current password when the account has
 * one (`current` null otherwise: a Google or Facebook sign-in of less than 10 minutes).
 */
export async function deleteAccount(
  confirmation: string,
  current: string | null,
  fetcher: typeof fetch = fetch,
  locale?: Locale,
): Promise<AccountOutcome> {
  if (confirmation.trim() !== DELETE_WORD) return { ok: false, error: "confirmation" };
  if (current !== null && !current) return { ok: false, error: "passwordMissing" };
  // The page's language, for the farewell email of an account without one (story 12-02, review round 2).
  const body = { confirmation: DELETE_WORD, ...(current !== null && { current }), ...(locale && { locale }) };
  return outcome(await send("/api/v1/me", json("DELETE", body), fetcher));
}
