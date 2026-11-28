import { clientIp } from './client-ip.js';

const req = (xff: string | undefined, remote = '10.0.0.5') => ({
  headers: xff === undefined ? {} : { 'x-forwarded-for': xff },
  socket: { remoteAddress: remote },
});

describe('clientIp', () => {
  it('without a trusted proxy, the socket address, whatever the header claims', () => {
    expect(clientIp(req('1.2.3.4'), 0)).toBe('10.0.0.5');
    expect(clientIp(req(undefined), 0)).toBe('10.0.0.5');
  });

  it('behind one proxy (the web rewrite), the address that proxy saw', () => {
    expect(clientIp(req('41.202.1.7'), 1)).toBe('41.202.1.7');
    // A caller writing its own header cannot pick its bucket: only the last entry counts.
    expect(clientIp(req('6.6.6.6, 41.202.1.7'), 1)).toBe('41.202.1.7');
  });

  it('two visitors behind the same proxy get two addresses', () => {
    expect(clientIp(req('41.202.1.7'), 1)).not.toBe(clientIp(req('41.202.9.9'), 1));
  });

  it('a chain shorter than the hops falls back to its first entry', () => {
    expect(clientIp(req(undefined), 2)).toBe('10.0.0.5');
  });
});
