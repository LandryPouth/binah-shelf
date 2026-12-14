import { fetchWithSession } from "./session-client";

/**
 * The admin's second factor from the browser (story 10-07), through the site's own origin
 * (`/api/v1/me/second-factor*`): the API checks the session, the code, the limit and journals it.
 * Never a code kept here: each call sends what was typed and forgets it.
 */

const BASE = "/api/v1/me/second-factor";

/** Keys of `secondFactor.errors` in fr.json; `gone` refreshes the page (the gate decides again). */
export type SecondFactorError = "invalid" | "rateLimited" | "gone" | "failed";

export type SetupOutcome = { ok: true; secret: string; otpauthUri: string } | { ok: false; error: SecondFactorError };
export type ConfirmOutcome = { ok: true; recoveryCodes: string[] } | { ok: false; error: SecondFactorError };
export type VerifyOutcome = { ok: true; recoveryCodesLeft: number } | { ok: false; error: SecondFactorError };

type ApiErrorBody = { error?: { code?: string } };

async function post(path: string, body: unknown, send: typeof fetch): Promise<Response | null> {
  try {
    return await fetchWithSession(
      `${BASE}/${path}`,
      {
        method: "POST",
        credentials: "same-origin",
        ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      },
      send,
    );
  } catch {
    return null;
  }
}

/** The API's refusal as the screen says it. */
async function refusal(res: Response | null): Promise<SecondFactorError> {
  if (!res) return "failed";
  if (res.status === 429) return "rateLimited";
  const code = ((await res.json().catch(() => ({}))) as ApiErrorBody).error?.code;
  if (code === "SECOND_FACTOR_INVALID") return "invalid";
  // Signed out, no longer an admin (404), or the factor changed meanwhile (409: enrolled in another
  // tab, or reset): the page asks the gate again.
  if (res.status === 401 || res.status === 404 || res.status === 409) return "gone";
  return "failed";
}

/** A new pending secret and its `otpauth` URI, for the QR code (409 once enrolled: `gone`). */
export async function startSetup(send: typeof fetch = fetch): Promise<SetupOutcome> {
  const res = await post("setup", undefined, send);
  if (!res?.ok) return { ok: false, error: await refusal(res) };
  const { secret, otpauthUri } = (await res.json()) as { secret: string; otpauthUri: string };
  return { ok: true, secret, otpauthUri };
}

/** The first code from the app: enrols it and returns the 10 recovery codes, shown once. */
export async function confirmSetup(code: string, send: typeof fetch = fetch): Promise<ConfirmOutcome> {
  const res = await post("confirm", { code }, send);
  if (!res?.ok) return { ok: false, error: await refusal(res) };
  const { recoveryCodes } = (await res.json()) as { recoveryCodes: string[] };
  return { ok: true, recoveryCodes };
}

/** A code from the app or a recovery code: this session opens the guichet for 12 hours. */
export async function verifySecondFactor(
  typed: { code: string } | { recoveryCode: string },
  send: typeof fetch = fetch,
): Promise<VerifyOutcome> {
  const res = await post("verify", typed, send);
  if (!res?.ok) return { ok: false, error: await refusal(res) };
  const { recoveryCodesLeft } = (await res.json()) as { recoveryCodesLeft: number };
  return { ok: true, recoveryCodesLeft };
}

/** Below this many recovery codes left, the screen warns. */
export const FEW_RECOVERY_CODES = 3;
