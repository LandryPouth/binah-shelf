import { readCookie, sessionCookies } from './auth-cookies.js';
import { deviceLabel } from './device-label.js';
import { readIdentityConfig } from './identity.config.js';

describe('readIdentityConfig', () => {
  const signingKey = 'x'.repeat(32);
  const web = { FRONTEND_URL: 'https://shelf.example.com' };

  it('refuses to start without a JWT_SECRET, or with a short one, naming the variable', () => {
    expect(() => readIdentityConfig({})).toThrow(/JWT_SECRET/);
    expect(() =>
      readIdentityConfig({ JWT_SECRET: 'change-me-in-dev' }),
    ).toThrow(/32 bytes/);
  });

  it('uses Secure cookies everywhere but development and tests, an unset NODE_ENV included', () => {
    expect(
      readIdentityConfig({ ...web, JWT_SECRET: signingKey, NODE_ENV: 'production' })
        .secureCookies,
    ).toBe(true);
    expect(
      readIdentityConfig({ ...web, JWT_SECRET: signingKey, NODE_ENV: 'preview' })
        .secureCookies,
    ).toBe(true);
    expect(
      readIdentityConfig({ JWT_SECRET: signingKey, NODE_ENV: 'development' })
        .secureCookies,
    ).toBe(false);
    expect(
      readIdentityConfig({ JWT_SECRET: signingKey, NODE_ENV: 'test' })
        .secureCookies,
    ).toBe(false);
    // `node dist/main.js` without NODE_ENV is a deploy: fail closed.
    expect(readIdentityConfig({ ...web, JWT_SECRET: signingKey }).secureCookies).toBe(
      true,
    );
  });

  // Story 13-01 review round 1, P1: the preview runs in development mode behind https.
  it('uses Secure cookies for an https site in development too; plain http stays local', () => {
    expect(readIdentityConfig({ ...web, JWT_SECRET: signingKey, NODE_ENV: 'development' }).secureCookies).toBe(true);
    expect(readIdentityConfig({ FRONTEND_URL: 'http://localhost:3000', JWT_SECRET: signingKey, NODE_ENV: 'development' }).secureCookies).toBe(false);
  });
});

describe('readIdentityConfig: the web origin of the emailed links', () => {
  const base = { JWT_SECRET: 'x'.repeat(32) };

  it('is the first FRONTEND_URL origin; localhost only in development and tests', () => {
    expect(
      readIdentityConfig({ ...base, NODE_ENV: 'production', FRONTEND_URL: ' https://shelf.example.com/x , https://b.example.com' })
        .webOrigin,
    ).toBe('https://shelf.example.com');
    expect(readIdentityConfig({ ...base, NODE_ENV: 'development' }).webOrigin).toBe('http://localhost:3000');
  });

  it('refuses to start outside development without FRONTEND_URL, an unset NODE_ENV included', () => {
    expect(() => readIdentityConfig({ ...base, NODE_ENV: 'production' })).toThrow(/FRONTEND_URL/);
    expect(() => readIdentityConfig(base)).toThrow(/FRONTEND_URL/);
  });
});

describe('session cookies', () => {
  it('are httpOnly and Lax; the refresh one is scoped to the auth routes', () => {
    const { access, refresh } = sessionCookies(true);
    expect(access).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 900,
    });
    expect(refresh).toMatchObject({
      httpOnly: true,
      secure: true,
      path: '/api/v1/auth',
      maxAge: 30 * 24 * 3600,
    });
  });

  it('reads one cookie from a header', () => {
    expect(readCookie('a=1; access_token=abc.def; b=2', 'access_token')).toBe(
      'abc.def',
    );
    expect(readCookie('xaccess_token=1', 'access_token')).toBeUndefined();
    expect(readCookie(undefined, 'access_token')).toBeUndefined();
    expect(readCookie('access_token=%E0%A4%A', 'access_token')).toBeUndefined();
  });
});

describe('deviceLabel', () => {
  it('keeps only the browser and the system', () => {
    expect(
      deviceLabel(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36',
      ),
    ).toBe('Chrome · Android');
    expect(
      deviceLabel(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('Safari · iOS');
    expect(
      deviceLabel(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36 Edg/131.0',
      ),
    ).toBe('Edge · Windows');
    expect(deviceLabel('curl/8.5')).toBeNull();
    expect(deviceLabel(undefined)).toBeNull();
  });
});

describe('account rules', () => {
  it('match the ones the web forms check (packages/shared)', async () => {
    // A variable specifier: Vitest resolves the workspace package at run time, while the
    // API's own build never compiles packages/shared (TypeScript sources, outside rootDir).
    const shared = '@binah/shared';
    const { ACCOUNT_RULES } = (await import(shared)) as {
      ACCOUNT_RULES: { passwordMin: number; passwordMax: number; nameMax: number };
    };
    const dto = await import('./auth.dto.js');
    expect({ min: dto.PASSWORD_MIN, max: dto.PASSWORD_MAX, name: dto.NAME_MAX }).toEqual({
      min: ACCOUNT_RULES.passwordMin,
      max: ACCOUNT_RULES.passwordMax,
      name: ACCOUNT_RULES.nameMax,
    });
    // Two cold dynamic imports: past the 5 s default when the machine is loaded.
  }, 20_000);
});
