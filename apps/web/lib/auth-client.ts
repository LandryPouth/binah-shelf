import { ACCOUNT_RULES, loginSchema, signupSchema, TERMS_VERSION } from "@binah/shared";
import type { Locale } from "./locale";

export type AuthMode = "login" | "signup";
export type AuthField = "name" | "email" | "password" | "acceptTerms";
/** Keys of `auth.errors` in fr.json. */
export type AuthErrorKey =
  | "email"
  | "passwordMissing"
  | "passwordShort"
  | "passwordLong"
  | "nameMissing"
  | "nameLong"
  | "termsRequired"
  | "termsChanged"
  | "invalidCredentials"
  | "emailTaken"
  | "rateLimited"
  | "failed";

export type AuthOutcome =
  | { ok: true }
  | { ok: false; fields: Partial<Record<AuthField, AuthErrorKey>>; form?: AuthErrorKey };

/** What the form holds: its typed fields, and the sign-up's box with the version it shows (story 13-03). */
type Values = Partial<Record<Exclude<AuthField, "acceptTerms">, string>> & { acceptTerms?: boolean; termsVersion?: string };

/** The French message of a field that failed a rule, the same rules as the API's. */
function fieldError(mode: AuthMode, field: AuthField, value = ""): AuthErrorKey {
  if (field === "email") return "email";
  if (field === "name") return value.trim() ? "nameLong" : "nameMissing";
  if (value.length > ACCOUNT_RULES.passwordMax) return "passwordLong";
  return mode === "login" ? "passwordMissing" : "passwordShort";
}

/** Checks the form before sending it: spares a round trip, the server still decides. */
export function checkForm(mode: AuthMode, values: Values): AuthOutcome & { data?: Values } {
  const parsed = (mode === "login" ? loginSchema : signupSchema).safeParse(values);
  // A sign-up needs the terms accepted (story 13-03): the API refuses it too.
  const unticked = mode === "signup" && values.acceptTerms !== true;
  if (parsed.success && !unticked) return { ok: true, data: mode === "signup" ? { ...parsed.data, acceptTerms: true, termsVersion: TERMS_VERSION } : parsed.data };
  const fields: Partial<Record<AuthField, AuthErrorKey>> = {};
  for (const issue of parsed.error?.issues ?? []) {
    const field = issue.path[0] as Exclude<AuthField, "acceptTerms">;
    fields[field] ??= fieldError(mode, field, values[field]);
  }
  if (unticked) fields.acceptTerms = "termsRequired";
  return { ok: false, fields };
}

type ApiErrorBody = { error?: { code?: string; details?: { field: string; rules: string[] }[] } };

/**
 * Sends the form to the API through the site's own origin (`/api/v1/auth/*`). The API
 * sets the session cookies itself; nothing of the answer is kept here. A sign-up carries the
 * page's language (`locale`): the account is recorded in the language it signed up in, not the
 * browser's (story 12-01, R4).
 */
export async function submitAuth(
  mode: AuthMode,
  values: Values,
  { locale, send = fetch }: { locale?: Locale; send?: typeof fetch } = {},
): Promise<AuthOutcome> {
  const checked = checkForm(mode, values);
  if (!checked.ok) return checked;
  const payload = mode === "signup" && locale ? { ...checked.data, locale } : checked.data;
  let res: Response;
  try {
    res = await send(`/api/v1/auth/${mode === "login" ? "login" : "register"}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(payload),
    });
  } catch {
    return { ok: false, fields: {}, form: "failed" };
  }
  if (res.ok) return { ok: true };
  const body = (await res.json().catch(() => ({}))) as ApiErrorBody;
  switch (body.error?.code) {
    case "INVALID_CREDENTIALS":
      return { ok: false, fields: {}, form: "invalidCredentials" };
    case "EMAIL_TAKEN":
      return { ok: false, fields: { email: "emailTaken" } };
    case "TERMS_REQUIRED":
      return { ok: false, fields: { acceptTerms: "termsRequired" } };
    case "TERMS_VERSION_CHANGED":
      return { ok: false, fields: {}, form: "termsChanged" };
    case "RATE_LIMITED":
      return { ok: false, fields: {}, form: "rateLimited" };
    case "VALIDATION_FAILED": {
      const fields: Partial<Record<AuthField, AuthErrorKey>> = {};
      for (const { field } of body.error.details ?? []) {
        if (field === "name" || field === "email" || field === "password") {
          fields[field] ??= fieldError(mode, field, values[field]);
        }
      }
      return { ok: false, fields, form: Object.keys(fields).length ? undefined : "failed" };
    }
    default:
      return { ok: false, fields: {}, form: "failed" };
  }
}
