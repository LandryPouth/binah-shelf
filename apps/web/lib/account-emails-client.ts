import { ACCOUNT_RULES, forgotPasswordSchema } from "@binah/shared";
import type { Locale } from "./locale";
import { safeNext } from "./safe-next";
import { fetchWithSession, refusedForTerms } from "./session-client";
import { isSocialProvider, type SocialProvider } from "./social";

/**
 * The browser side of the links sent by email (story 02-04): ask for a reset link, set a
 * new password, confirm the address, resend the confirmation. Everything goes through
 * the site's own origin (`/api/v1/auth/*`); no token is ever stored here, the one of a
 * link only travels from the address bar to the API.
 */

/** Keys of `accountEmails.errors` in fr.json; `alreadyLinked` is `accountEmails.social.alreadyLinked`. */
export type AccountEmailError = "email" | "passwordShort" | "passwordLong" | "linkInvalid" | "rateLimited" | "failed";

export type Outcome = { ok: true } | { ok: false; error: AccountEmailError };
/** `terms`: the reader declined the acceptance step (story 13-03), so nothing was asked for. */
export type ResendOutcome = Outcome | { ok: false; error: "terms" };

type ApiErrorBody = { error?: { code?: string } };

async function post(path: string, body: unknown, send: typeof fetch, call: (input: string, init: RequestInit) => Promise<Response> = send): Promise<Response | null> {
  try {
    return await call(`/api/v1/auth/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return null;
  }
}

async function outcome(res: Response | null, invalidCode?: string): Promise<Outcome> {
  if (!res) return { ok: false, error: "failed" };
  if (res.ok) return { ok: true };
  if (res.status === 429) return { ok: false, error: "rateLimited" };
  const body = (await res.json().catch(() => ({}))) as ApiErrorBody;
  if (invalidCode && body.error?.code === invalidCode) return { ok: false, error: "linkInvalid" };
  return { ok: false, error: "failed" };
}

/** « Mot de passe oublié » : the same answer whether an account exists or not. */
/**
 * Asks for a reset link. `locale` is the page's language: an account without one, or an unknown
 * address, gets the email in it, whatever the browser's own settings (review 12-02 round 1, P2-1).
 */
export async function requestPasswordReset(email: string, { locale, send = fetch }: { locale?: Locale; send?: typeof fetch } = {}): Promise<Outcome> {
  const parsed = forgotPasswordSchema.safeParse({ email });
  if (!parsed.success) return { ok: false, error: "email" };
  return outcome(await post("password/forgot", locale ? { ...parsed.data, locale } : parsed.data, send));
}

/** The password rule of sign-up, checked first; the API decides. */
export function checkNewPassword(password: string): AccountEmailError | null {
  if (password.length < ACCOUNT_RULES.passwordMin) return "passwordShort";
  if (password.length > ACCOUNT_RULES.passwordMax) return "passwordLong";
  return null;
}

export async function resetPassword(token: string, password: string, send: typeof fetch = fetch): Promise<Outcome> {
  // A link cut short: the API would only answer VALIDATION_FAILED.
  if (!token) return { ok: false, error: "linkInvalid" };
  const invalid = checkNewPassword(password);
  if (invalid) return { ok: false, error: invalid };
  return outcome(await post("password/reset", { token, password }, send), "RESET_TOKEN_INVALID");
}

export async function confirmEmail(token: string, send: typeof fetch = fetch): Promise<Outcome> {
  if (!token) return { ok: false, error: "linkInvalid" };
  return outcome(await post("email/confirm", { token }, send), "CONFIRM_TOKEN_INVALID");
}

/** Sends the confirmation link again, in the page's language (`locale`) when the account has none. */
export async function resendConfirmation(send: typeof fetch = fetch, locale?: Locale): Promise<ResendOutcome> {
  // The one signed-in route here: refused until the terms are accepted (story 13-03).
  const signedIn = (input: string, init: RequestInit) => fetchWithSession(input, init, send);
  const res = await post("email/send-confirmation", locale ? { locale } : undefined, send, signedIn);
  if (res && (await refusedForTerms(res))) return { ok: false, error: "terms" };
  return outcome(res);
}

/**
 * A Google or Facebook sign-in without an address Binah can trust (story 02-05): the
 * link goes to the typed address. Only this browser can use it (its pending cookie).
 */
/** Asks for the link proving the typed address, in the page's language (`locale`, as `requestPasswordReset`). */
export async function requestSocialEmail(email: string, { locale, send = fetch }: { locale?: Locale; send?: typeof fetch } = {}): Promise<Outcome> {
  const parsed = forgotPasswordSchema.safeParse({ email });
  if (!parsed.success) return { ok: false, error: "email" };
  return outcome(await post("social/email", locale ? { ...parsed.data, locale } : parsed.data, send), "SOCIAL_LINK_INVALID");
}

export type SocialConfirmOutcome =
  | { ok: true; next: string }
  | { ok: false; error: AccountEmailError }
  /** That Binah account has another account of `provider` (null: the API did not say which). */
  | { ok: false; error: "alreadyLinked"; provider: SocialProvider | null };

/** The link followed here: signed in (the API sets the cookies), then on to `next`. */
export async function confirmSocialEmail(token: string, send: typeof fetch = fetch): Promise<SocialConfirmOutcome> {
  if (!token) return { ok: false, error: "linkInvalid" };
  const res = await post("social/email/confirm", { token }, send);
  if (res?.ok) {
    const body = (await res.json().catch(() => ({}))) as { next?: unknown };
    return { ok: true, next: safeNext(typeof body.next === "string" ? body.next : "/") };
  }
  if (res?.status === 409) {
    const body = (await res.json().catch(() => ({}))) as { error?: { details?: { provider?: unknown } } };
    const provider = body.error?.details?.provider;
    return { ok: false, error: "alreadyLinked", provider: isSocialProvider(provider) ? provider : null };
  }
  const failed = await outcome(res, "SOCIAL_LINK_INVALID");
  return failed.ok ? { ok: false, error: "failed" } : failed;
}

/**
 * The sign-in waiting in this browser: `waiting: false` when nothing waits (expired,
 * started in another browser), else the address the provider offered (unverified, to
 * prefill the field). `null` when the API could not be asked: the form stays.
 */
export type SocialPending = { waiting: false } | { waiting: true; email: string | null };

export async function readSocialPending(send: typeof fetch = fetch): Promise<SocialPending | null> {
  try {
    const res = await send("/api/v1/auth/social/pending", { credentials: "same-origin", cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as { provider?: unknown; email?: unknown };
    if (!isSocialProvider(body.provider)) return { waiting: false };
    return { waiting: true, email: typeof body.email === "string" ? body.email : null };
  } catch {
    return null;
  }
}
