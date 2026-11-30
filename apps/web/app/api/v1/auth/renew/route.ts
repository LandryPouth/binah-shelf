import { apiUrl } from "@/lib/api-url";
import { CLIENT_IP_HEADER, EDGE_PROOF_HEADER } from "@/lib/edge";

/**
 * The browser's session renewal, served by this server rather than rewritten to the API.
 * It sits under `/api/v1/auth`, so the browser sends the refresh cookie with it, and it
 * forwards that call to the API's `POST /v1/auth/refresh` unchanged, cookies included.
 * One difference: the API's 401 « no session to renew » becomes a 204. A signed-out
 * visitor with a leftover `signed_in` hint (a revoked or expired session) then costs no
 * failed request in the console, on a public page they never asked to sign in on. The
 * cookies the API clears in that answer still reach the browser, so it stops trying.
 */
const FORWARDED = ["cookie", "origin", "sec-fetch-site", "user-agent", "x-request-id", CLIENT_IP_HEADER, EDGE_PROOF_HEADER];

/** Longest the renewal waits for the API before answering 502: a hung API never holds the browser's request. */
export const RENEW_TIMEOUT_MS = 5_000;

/** The API's request id, kept on the answer so a failed renewal can be found in its logs. */
const REQUEST_ID = "x-request-id";

export async function POST(request: Request): Promise<Response> {
  const headers = new Headers();
  for (const name of FORWARDED) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  let upstream: Response;
  try {
    upstream = await fetch(`${apiUrl()}/v1/auth/refresh`, {
      method: "POST",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(RENEW_TIMEOUT_MS),
    });
  } catch {
    // API down, unreachable or too slow: the error shape of the API, never a raw crash.
    return unreachable(request.headers.get(REQUEST_ID));
  }
  const refused = upstream.status === 401;
  const answer = new Response(refused ? null : upstream.body, {
    status: refused ? 204 : upstream.status,
    headers: refused ? undefined : { "content-type": upstream.headers.get("content-type") ?? "application/json" },
  });
  for (const cookie of upstream.headers.getSetCookie()) answer.headers.append("set-cookie", cookie);
  const requestId = upstream.headers.get(REQUEST_ID);
  if (requestId) answer.headers.set(REQUEST_ID, requestId);
  answer.headers.set("cache-control", "no-store");
  return answer;
}

/** The API could not be reached: 502 in the API's error shape, uncached, with the request id when there is one. */
function unreachable(requestId: string | null): Response {
  const id = requestId ?? crypto.randomUUID();
  return Response.json(
    { error: { code: "UPSTREAM_UNAVAILABLE", message: "Le service est momentanément indisponible.", requestId: id } },
    { status: 502, headers: { "cache-control": "no-store", [REQUEST_ID]: id } },
  );
}
