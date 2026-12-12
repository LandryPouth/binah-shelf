import { describe, expect, it } from 'vitest';
import { throttlerOptions } from './throttler-options.js';

const PROOF = 'test-proof';
const env = { EDGE_PROXY_SECRET: PROOF } as NodeJS.ProcessEnv;
/** The global (per-address) tracker, as the app module configures it. */
const tracker = (ip: string) =>
  throttlerOptions(env).getTracker!({ headers: { 'x-binah-client-ip': ip, 'x-binah-edge': PROOF } } as never, undefined as never);

describe('global per-address throttler (story 14-03, ported)', () => {
  it('one IPv6 subscriber (its /64) is one bucket', async () => {
    expect(await tracker('2001:db8:1:2::a')).toBe(await tracker('2001:db8:1:2::b'));
    expect(await tracker('2001:db8:1:2:0:0:0:a')).toBe(await tracker('2001:db8:1:2::a'));
    expect(await tracker('2001:db8:1:3::a')).not.toBe(await tracker('2001:db8:1:2::a'));
  });

  it('an IPv4-mapped IPv6 address is its IPv4', async () => {
    expect(await tracker('::ffff:41.202.1.1')).toBe(await tracker('41.202.1.1'));
    expect(await tracker('41.202.1.2')).not.toBe(await tracker('41.202.1.1'));
  });

  it('keeps 120 a minute, raised by THROTTLE_LIMIT', () => {
    const global = throttlerOptions({} as NodeJS.ProcessEnv).throttlers.find((t) => t.name === 'default')!;
    expect([global.ttl, global.limit]).toEqual([60_000, 120]);
    const raised = throttlerOptions({ THROTTLE_LIMIT: '5000' } as NodeJS.ProcessEnv).throttlers.find((t) => t.name === 'default')!;
    expect(raised.limit).toBe(5000);
  });
});
