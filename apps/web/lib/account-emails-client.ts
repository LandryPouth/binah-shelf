import { ACCOUNT_RULES, forgotPasswordSchema } from "@binah/shared";

/**
 * The browser side of the links sent by email (story 02-04): ask for a reset link, set a
 * new password, confirm the address, resend the confirmation. Everything goes through
 * the site's own origin (`/api/v1/auth/*`); no token is ever stored here, the one of a
 * link only travels from the address bar to the API.
 */

/** Keys of `accountEmails.errors` in fr.json. */
export type AccountEmailError = "email" | "passwordShort" | "passwordLong" | "linkInvalid" | "rateLimited" | "failed";

export type Outcome = { ok: true } | { ok: false; error: AccountEmailError };

type ApiErrorBody = { error?: { code?: string } };

async function post(path: string, body: unknown, send: typeof fetch): Promise<Response | null> {
  try {
    return await send(`/api/v1/auth/${path}`, {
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
export async function requestPasswordReset(email: string, send: typeof fetch = fetch): Promise<Outcome> {
  const parsed = forgotPasswordSchema.safeParse({ email });
  if (!parsed.success) return { ok: false, error: "email" };
  return outcome(await post("password/forgot", parsed.data, send));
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

export async function resendConfirmation(send: typeof fetch = fetch): Promise<Outcome> {
  return outcome(await post("email/send-confirmation", undefined, send));
}
