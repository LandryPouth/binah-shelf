/**
 * Naming the visitor to the API. The rewrite of `/api/v1/*` and the server-side client
 * both reach the API from this server's address, so every visitor would share one rate
 * limit. The visitor's address goes in `x-binah-client-ip`, with `EDGE_PROXY_SECRET`
 * as proof that this server wrote it (apps/api/src/common/client-ip.ts).
 */
export const CLIENT_IP_HEADER = "x-binah-client-ip";
export const EDGE_PROOF_HEADER = "x-binah-edge";

/**
 * The visitor's address, as the hosting platform reports it. Vercel overwrites
 * `x-real-ip` and `x-forwarded-for` with the real client, so a browser cannot forge
 * them there; without such a platform (local development) they are the browser's word.
 */
export function visitorAddress(headers: Headers): string | null {
  const real = headers.get("x-real-ip")?.trim();
  if (real) return real;
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
}

/**
 * The headers that name the visitor, replacing whatever the browser sent under those
 * names. Without `EDGE_PROXY_SECRET`, none: the API then keys on this server's address.
 */
export function edgeHeaders(incoming: Headers, secret = process.env.EDGE_PROXY_SECRET): Headers {
  const headers = new Headers(incoming);
  headers.delete(CLIENT_IP_HEADER);
  headers.delete(EDGE_PROOF_HEADER);
  const address = visitorAddress(incoming);
  if (secret && address) {
    headers.set(CLIENT_IP_HEADER, address);
    headers.set(EDGE_PROOF_HEADER, secret);
  }
  return headers;
}
