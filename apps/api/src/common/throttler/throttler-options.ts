import { createHash } from 'node:crypto';
import type { ThrottlerModuleOptions, ThrottlerOptions } from '@nestjs/throttler';
import { clientIp } from '../client-ip.js';
import { PER_USER_LIMITS, PER_USER_LIMIT_NAMES } from './per-user-limits.js';

type ThrottlerSetup = Exclude<ThrottlerModuleOptions, ThrottlerOptions[]> & { throttlers: ThrottlerOptions[] };

/**
 * The account a per-user limit counts (story 14-03), read from the session the guard before it
 * checked. A route without the session guard has no account: it falls back to the address,
 * never to one shared bucket.
 */
export function perUserTracker(req: { user?: { id?: unknown } | null } & Parameters<typeof clientIp>[0]): string {
  const id = req.user?.id;
  return typeof id === 'string' && id ? `user:${id}` : `ip:${clientIp(req)}`;
}

/**
 * The app's throttlers. `default`: 120 requests a minute per client address (common/client-ip.ts:
 * the web server names the visitor; an IPv6 counts by its /64, an IPv4-mapped one as its IPv4),
 * counted by the global `AppThrottlerGuard`; THROTTLE_LIMIT raises it for load scripts. The
 * `perUser*` ones (per-user-limits.ts) are counted only by `UserThrottlerGuard`, on the routes that
 * name them: by account, one bucket per account and limit whatever the route.
 */
export function throttlerOptions(env: NodeJS.ProcessEnv = process.env): ThrottlerSetup {
  return {
    throttlers: [
      { name: 'default', ttl: 60_000, limit: Number(env.THROTTLE_LIMIT) || 120 },
      ...PER_USER_LIMIT_NAMES.map(
        (name): ThrottlerOptions => ({
          name,
          ...PER_USER_LIMITS[name],
          getTracker: (req) => perUserTracker(req),
          generateKey: (_context, tracker, throttler) =>
            createHash('sha256').update(`${throttler}-${tracker}`).digest('hex'),
          // Retry-After is set by UserThrottlerGuard on a refusal; no per-limit headers otherwise.
          setHeaders: false,
        }),
      ),
    ],
    getTracker: (req) => clientIp(req, env),
  };
}
