/**
 * The browser's side of a session. The tokens are httpOnly cookies the page never reads:
 * these helpers only ask the API, through the site's own origin, to renew or end them.
 */

/** Served by `app/api/v1/auth/renew/route.ts`: the API's refresh, with « nothing to renew » as a 204. */
const REFRESH_URL = "/api/v1/auth/renew";
const LOGOUT_URL = "/api/v1/auth/logout";

let inflight: Promise<boolean> | null = null;

/**
 * One refresh at a time per tab: calls made meanwhile share its answer. `true` when the
 * API renewed the session (200, new cookies set); `false` when there was nothing to
 * renew (204), it failed, or it is unreachable.
 */
export function refreshSession(send: typeof fetch = fetch): Promise<boolean> {
  inflight ??= send(REFRESH_URL, { method: "POST", credentials: "same-origin" })
    .then(
      (res) => res.status === 200,
      () => false,
    )
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** The guichet's API (story 10-07): it answers an expired session with the unknown route's 404, never a 401. */
const ADMIN_ONLY = /^\/api\/v1\/(admin|me\/second-factor)(\/|\?|$)/;

/**
 * What a server read of the guichet's API gets when it is refused (story 10-07): 404 to anyone but a
 * confirmed admin, 403 without the second factor (401 kept for a session gone between the two).
 */
export const ADMIN_REFUSALS: ReadonlySet<number> = new Set([401, 403, 404]);

type ApiErrorBody = { error?: { code?: string } };

/** The API's error code of an answer, read from a copy (the caller may still read the body). */
export async function errorCodeOf(res: Response): Promise<string | undefined> {
  // Inside the chain: an answer that cannot be copied or read has no code.
  const body = (await Promise.resolve()
    .then(() => res.clone().json())
    .catch(() => null)) as ApiErrorBody | null;
  return body?.error?.code;
}

/**
 * The guichet's gate refused the call (story 10-07): the unknown route's 404 (`NOT_FOUND`, not an
 * admin or no session) or 403 `SECOND_FACTOR_REQUIRED` (the 12 hours are over). A refresh of the
 * page brings the gate back: the 404 page or the code screen.
 */
export async function refusedByAdminGate(res: Response): Promise<boolean> {
  if (res.status === 401) return true;
  if (res.status !== 403 && res.status !== 404) return false;
  const code = await errorCodeOf(res);
  return res.status === 404 ? code === "NOT_FOUND" : code === "SECOND_FACTOR_REQUIRED";
}

/**
 * What the guichet's gate refused, for an admin action outside the guichet (a book page, story 10-07
 * review 1): `secondFactor` when the 12 hours are over (403 `SECOND_FACTOR_REQUIRED`: the admin opens the
 * guichet to give a code), `signedOut` for the unknown route's 404 or a 401, null when the gate let it
 * through and the route itself answered.
 */
export async function adminGateRefusal(res: Response): Promise<"secondFactor" | "signedOut" | null> {
  if (res.status === 403) return (await errorCodeOf(res)) === "SECOND_FACTOR_REQUIRED" ? "secondFactor" : null;
  return (await refusedByAdminGate(res)) ? "signedOut" : null;
}

/** The API refused an account that has not accepted the current terms (story 13-03). */
export async function refusedForTerms(res: Response): Promise<boolean> {
  return res.status === 403 && (await errorCodeOf(res)) === "TERMS_NOT_ACCEPTED";
}

/**
 * The acceptance step on screen (story 13-03, `TermsGate`): shows itself, and answers `true` once
 * the terms are accepted, `false` when the reader chose to go on reading without.
 */
type TermsStep = () => Promise<boolean>;
let termsStep: TermsStep | null = null;

export function onTermsRefused(step: TermsStep): () => void {
  termsStep = step;
  return () => {
    if (termsStep === step) termsStep = null;
  };
}

/**
 * `fetch` for API calls that need the session: on a 401, one refresh, then the call once
 * more. The guichet's API says 404 `NOT_FOUND` where others say 401: the same refresh then.
 * A refused refresh returns the first answer: the caller sends the reader to sign in.
 *
 * 403 `TERMS_NOT_ACCEPTED` (the terms changed since the page was read, or the reader went on
 * without accepting) opens the acceptance step, the one place that handles it: accepted, the call
 * is sent once more and the caller sees only that answer; declined, it sees the refusal.
 * `background`: a call the reader did not make never opens the step.
 */
export async function fetchWithSession(
  input: string,
  init?: RequestInit,
  send: typeof fetch = fetch,
  { background = false }: { background?: boolean } = {},
): Promise<Response> {
  const res = await withRenewal(input, init, send);
  if (background || !termsStep || !(await refusedForTerms(res))) return res;
  return (await termsStep()) ? withRenewal(input, init, send) : res;
}

async function withRenewal(input: string, init: RequestInit | undefined, send: typeof fetch): Promise<Response> {
  const first = await send(input, init);
  if (input.startsWith("/api/v1/auth/")) return first;
  const expired =
    first.status === 401 || (first.status === 404 && ADMIN_ONLY.test(input) && (await errorCodeOf(first)) === "NOT_FOUND");
  if (!expired) return first;
  if (!(await refreshSession(send))) return first;
  return send(input, init);
}

/** Ends this device's session (cookies cleared by the API). `false` when the API is unreachable or answers anything but 2xx. */
export async function signOut(send: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await send(LOGOUT_URL, { method: "POST", credentials: "same-origin" });
    return res.ok;
  } catch {
    return false;
  }
}
