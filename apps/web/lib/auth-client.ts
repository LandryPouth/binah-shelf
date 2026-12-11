import { ACCOUNT_RULES, loginSchema, signupSchema } from "@binah/shared";
import type { Locale } from "./locale";

export type AuthMode = "login" | "signup";
export type AuthField = "name" | "email" | "password";
/** Keys of `auth.errors` in fr.json. */
export type AuthErrorKey =
  | "email"
  | "passwordMissing"
  | "passwordShort"
  | "passwordLong"
  | "nameMissing"
  | "nameLong"
  | "invalidCredentials"
  | "emailTaken"
  | "rateLimited"
  | "failed";

export type AuthOutcome =
  | { ok: true }
  | { ok: false; fields: Partial<Record<AuthField, AuthErrorKey>>; form?: AuthErrorKey };

type Values = Partial<Record<AuthField, string>>;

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
  if (parsed.success) return { ok: true, data: parsed.data };
  const fields: Partial<Record<AuthField, AuthErrorKey>> = {};
  for (const issue of parsed.error.issues) {
    const field = issue.path[0] as AuthField;
    fields[field] ??= fieldError(mode, field, values[field]);
  }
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
