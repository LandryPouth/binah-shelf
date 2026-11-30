import { openSealed, safeNextPath, sealCookieKey, seal } from './social-cookies.js';

describe('sealed social cookies', () => {
  const key = sealCookieKey('test-only-secret-of-at-least-thirty-two-bytes!!');
  const payload = { p: 'google', s: 'state-value', v: 'verifier', n: '/cart' };

  it('given a sealed value, when opened before it expires, then the payload comes back', () => {
    const value = seal(key, payload, 60_000, 1_000);
    expect(openSealed(key, value, 1_000 + 59_999)).toEqual(payload);
  });

  it('given a sealed value, when opened after it expires, then nothing comes back', () => {
    const value = seal(key, payload, 60_000, 1_000);
    expect(openSealed(key, value, 1_000 + 60_000)).toBeNull();
  });

  it('given a payload changed by the browser, when opened, then nothing comes back', () => {
    const value = seal(key, payload, 60_000, 1_000);
    const [body, mac] = value.split('.');
    const forged = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(body!, 'base64url').toString()), n: '//evil.example' }),
    ).toString('base64url');
    expect(openSealed(key, `${forged}.${mac}`, 1_000)).toBeNull();
  });

  it('given a value sealed with another key, when opened, then nothing comes back', () => {
    const other = sealCookieKey('another-secret-of-at-least-thirty-two-bytes!!!');
    expect(openSealed(key, seal(other, payload, 60_000, 1_000), 1_000)).toBeNull();
  });

  it('given garbage, when opened, then nothing comes back and nothing throws', () => {
    for (const value of [undefined, '', '.', 'abc', 'abc.def', 'a.b.c', `${'x'.repeat(5000)}.y`])
      expect(openSealed(key, value, 1_000)).toBeNull();
  });
});

describe('safeNextPath', () => {
  it('keeps a path of this site, query included', () => {
    expect(safeNextPath('/books/le-ventre?from=search')).toBe('/books/le-ventre?from=search');
  });

  it.each([
    'https://evil.example/',
    '//evil.example',
    '/\\evil.example',
    'javascript:alert(1)',
    '/login',
    '/signup?x=1',
    '/a\nb',
    '',
    `/${'a'.repeat(2048)}`,
  ])('sends %j home', (value) => {
    expect(safeNextPath(value)).toBe('/');
  });

  it('sends a missing or repeated value home', () => {
    expect(safeNextPath(undefined)).toBe('/');
    expect(safeNextPath(['/cart', '/shelf'])).toBe('/');
  });
});
