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

/**
 * `fetch` for API calls that need the session: on a 401, one refresh, then the call once
 * more. A refused refresh returns the first 401: the caller sends the reader to sign in.
 */
export async function fetchWithSession(
  input: string,
  init?: RequestInit,
  send: typeof fetch = fetch,
): Promise<Response> {
  const first = await send(input, init);
  if (first.status !== 401 || input.startsWith("/api/v1/auth/")) return first;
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
