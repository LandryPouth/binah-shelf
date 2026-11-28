import { clientIp, normaliseIp, trustedHops } from './client-ip.js';

const PROOF = 'edge-proof-for-tests';
const req = (headers: Record<string, string> = {}, remote = '10.0.0.5') => ({
  headers,
  socket: { remoteAddress: remote },
});
const env = (extra: Record<string, string> = {}) => ({ EDGE_PROXY_SECRET: PROOF, ...extra });

describe('clientIp', () => {
  it('trusts the address the web server names, only with the shared secret', () => {
    const named = { 'x-binah-client-ip': '41.202.1.7', 'x-binah-edge': PROOF };
    expect(clientIp(req(named), env())).toBe('41.202.1.7');
    expect(clientIp(req({ ...named, 'x-binah-edge': 'guess' }), env())).toBe('10.0.0.5');
    expect(clientIp(req({ 'x-binah-client-ip': '41.202.1.7' }), env())).toBe('10.0.0.5');
    // No secret configured: the header is never trusted, whatever it carries.
    expect(clientIp(req(named), {})).toBe('10.0.0.5');
  });

  it('a forwarded header the caller wrote proves nothing without a trusted proxy', () => {
    expect(clientIp(req({ 'x-forwarded-for': '1.2.3.4' }), env())).toBe('10.0.0.5');
  });

  it('behind the API platform’s appending proxies, the address the first of them saw', () => {
    const e = env({ TRUST_PROXY_HOPS: '1' });
    expect(clientIp(req({ 'x-forwarded-for': '41.202.1.7' }), e)).toBe('41.202.1.7');
    expect(clientIp(req({ 'x-forwarded-for': '6.6.6.6, 41.202.1.7' }), e)).toBe('41.202.1.7');
    expect(clientIp(req({}), env({ TRUST_PROXY_HOPS: '2' }))).toBe('10.0.0.5');
  });

  it('refuses a TRUST_PROXY_HOPS that is not a whole number', () => {
    expect(() => trustedHops({ TRUST_PROXY_HOPS: '1.5' })).toThrow(/whole number/);
    expect(trustedHops({})).toBe(0);
  });
});

describe('normaliseIp', () => {
  it('drops ports, unwraps IPv4-mapped addresses, keys IPv6 by its /64', () => {
    expect(normaliseIp('41.202.1.7:51234')).toBe('41.202.1.7');
    expect(normaliseIp('::ffff:41.202.1.7')).toBe('41.202.1.7');
    expect(normaliseIp('[2001:db8:1:2::9]:443')).toBe('2001:db8:1:2::/64');
    expect(normaliseIp('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe(normaliseIp('2001:db8:1:2::1'));
    expect(normaliseIp('not-an-ip')).toBeNull();
  });
});
