import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

/** Set by the web server's proxy on every `/api/v1/*` call, and by its server-side API client. */
export const CLIENT_IP_HEADER = 'x-binah-client-ip';
/** Proves the header above comes from the web server: the shared `EDGE_PROXY_SECRET`. */
export const EDGE_PROOF_HEADER = 'x-binah-edge';

/** The parts of a request `clientIp` reads (Node's `IncomingMessage`, Express or Fastify). */
interface RequestLike {
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
  ip?: string;
}

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

/**
 * The address a request comes from, for rate limits.
 *
 * Browser calls reach the API through the web server's rewrite, which forwards the
 * browser's own `X-Forwarded-For` unchanged (it appends nothing): that header proves
 * nothing. So the web server names the client in `x-binah-client-ip`, read from its
 * platform (Vercel overwrites the client's headers), with `EDGE_PROXY_SECRET` as proof.
 * Any other request is keyed on the address its connection comes from, read behind
 * `TRUST_PROXY_HOPS` appending proxies of the API's own platform (0: the socket).
 *
 * Addresses are normalised: no port, IPv4-mapped IPv6 unwrapped, IPv6 keyed by its /64
 * (one subscriber's block).
 */
export function clientIp(
  req: RequestLike,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const claimed = first(req.headers?.[CLIENT_IP_HEADER]);
  if (claimed && edgeProofHolds(first(req.headers?.[EDGE_PROOF_HEADER]), env)) {
    const ip = normaliseIp(claimed);
    if (ip) return ip;
  }
  const remote = req.socket?.remoteAddress ?? req.ip ?? '';
  const hops = trustedHops(env);
  let address = remote;
  if (hops > 0) {
    const header = req.headers?.['x-forwarded-for'];
    const forwarded = (Array.isArray(header) ? header.join(',') : (header ?? ''))
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    const chain = [...forwarded, remote];
    address = chain[Math.max(0, chain.length - 1 - hops)] ?? remote;
  }
  return normaliseIp(address) ?? 'unknown';
}

function edgeProofHolds(
  proof: string | undefined,
  env: NodeJS.ProcessEnv,
): boolean {
  const secret = env.EDGE_PROXY_SECRET;
  if (!secret || !proof) return false;
  const a = Buffer.from(proof);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** `TRUST_PROXY_HOPS`, a whole number; anything else is refused at startup. */
export function trustedHops(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.TRUST_PROXY_HOPS?.trim();
  if (!raw) return 0;
  if (!/^\d+$/.test(raw))
    throw new Error(
      `TRUST_PROXY_HOPS must be a whole number of proxies, got "${raw}"`,
    );
  return Number(raw);
}

/** A comparable key for an address, or null when it is not one. */
export function normaliseIp(raw: string): string | null {
  let value = raw.trim();
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(value);
  if (bracketed) value = bracketed[1]!;
  else if (/^[\d.]+:\d+$/.test(value)) value = value.slice(0, value.lastIndexOf(':'));
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(value);
  if (mapped) value = mapped[1]!;
  const version = isIP(value);
  if (version === 4) return value;
  if (version === 6) return `${expandIpv6(value).slice(0, 4).join(':')}::/64`;
  return null;
}

function expandIpv6(value: string): string[] {
  const [head = '', tail] = value.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const missing = 8 - left.length - right.length;
  return [...left, ...Array<string>(Math.max(0, missing)).fill('0'), ...right].map(
    (part) => part.replace(/^0+(?=.)/, ''),
  );
}
