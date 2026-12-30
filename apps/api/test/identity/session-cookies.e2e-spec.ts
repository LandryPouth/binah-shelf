import { Controller, Get, type INestApplication, Res } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../../src/app.setup.js';
import { ACCESS_COOKIE, REFRESH_COOKIE, REFRESH_COOKIE_PATH, SESSION_HINT_COOKIE } from '../../src/identity/auth-cookies.js';
import type { SignedIn } from '../../src/identity/auth.service.js';
import { readIdentityConfig } from '../../src/identity/identity.config.js';
import { IDENTITY_CONFIG } from '../../src/identity/identity.tokens.js';
import { SessionResponses } from '../../src/identity/session-responses.js';

/** The e2e config's test-only signing secret, never a literal here. */
const SECRET = process.env.JWT_SECRET;

/** Signs a fixed user in through the one writer of session cookies (every sign-in path uses it). */
@Controller('probe')
class SignInProbe {
  constructor(private readonly sessions: SessionResponses) {}

  @Get('sign-in')
  signIn(@Res({ passthrough: true }) res: unknown) {
    const signedIn = { user: { id: 'u1' }, tokens: { accessToken: 'a.b.c', refreshToken: 'r' } } as unknown as SignedIn;
    return this.sessions.signedIn(res, signedIn);
  }
}

async function appWith(env: NodeJS.ProcessEnv): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    controllers: [SignInProbe],
    providers: [SessionResponses, { provide: IDENTITY_CONFIG, useValue: readIdentityConfig(env) }],
  }).compile();
  const app = configureApp(moduleRef.createNestApplication({ logger: false }), env);
  await app.init();
  return app;
}

function cookiesOf(header: string[] | string | undefined): Map<string, string> {
  const lines = Array.isArray(header) ? header : header ? [header] : [];
  return new Map(lines.map((line) => [line.slice(0, line.indexOf('=')), line]));
}

describe('session cookies (story 13-02)', () => {
  it('in production, each session cookie is HttpOnly, Secure, SameSite=Lax and host-only (no Domain)', async () => {
    const app = await appWith({ NODE_ENV: 'production', JWT_SECRET: SECRET, FRONTEND_URL: 'https://binahshelf.cm' });
    try {
      const res = await request(app.getHttpServer()).get('/v1/probe/sign-in').expect(200);
      const cookies = cookiesOf(res.headers['set-cookie']);
      for (const name of [ACCESS_COOKIE, REFRESH_COOKIE, SESSION_HINT_COOKIE]) {
        const line = cookies.get(name);
        expect(line, name).toBeDefined();
        expect(line).toMatch(/;\s*HttpOnly(;|$)/i);
        expect(line).toMatch(/;\s*Secure(;|$)/i);
        expect(line).toMatch(/;\s*SameSite=Lax(;|$)/i);
        expect(line).not.toMatch(/;\s*Domain=/i);
      }
      expect(cookies.get(REFRESH_COOKIE)).toContain(`Path=${REFRESH_COOKIE_PATH}`);
      // The answer names the user, never a token: the page cannot keep one anywhere.
      expect(JSON.stringify(res.body)).not.toContain('a.b.c');
    } finally {
      await app.close();
    }
  });

  it('in development on plain http, the cookies are not Secure (localhost) but stay HttpOnly and Lax', async () => {
    const app = await appWith({ NODE_ENV: 'development', JWT_SECRET: SECRET, FRONTEND_URL: 'http://localhost:3000' });
    try {
      const res = await request(app.getHttpServer()).get('/v1/probe/sign-in').expect(200);
      const access = cookiesOf(res.headers['set-cookie']).get(ACCESS_COOKIE);
      expect(access).toMatch(/HttpOnly/i);
      expect(access).toMatch(/SameSite=Lax/i);
      expect(access).not.toMatch(/;\s*Secure(;|$)/i);
    } finally {
      await app.close();
    }
  });
});
