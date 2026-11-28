/** The parts of a request `clientIp` reads (Node's `IncomingMessage`, Express or Fastify). */
interface RequestLike {
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
  ip?: string;
}

/**
 * The address a request comes from, for rate limits. `TRUST_PROXY_HOPS` is the number
 * of proxies in front of the API that append to `X-Forwarded-For` (the web server's
 * rewrite of `/api/v1/*` is one). The client is that many entries from the right of the
 * chain (the socket address last); entries further left are the caller's own words and
 * never trusted. 0, the default: the socket address, whatever the header says.
 */
export function clientIp(
  req: RequestLike,
  hops = Number(process.env.TRUST_PROXY_HOPS) || 0,
): string {
  const remote = req.socket?.remoteAddress ?? req.ip ?? 'unknown';
  if (hops <= 0) return remote;
  const header = req.headers?.['x-forwarded-for'];
  const forwarded = (Array.isArray(header) ? header.join(',') : (header ?? ''))
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const chain = [...forwarded, remote];
  return chain[Math.max(0, chain.length - 1 - hops)]!;
}
