import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { MailSender } from '../../src/common/mail/mail-sender.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { emailWith, FakeMailSender, setCookies } from './account-email-helpers.js';
import { TERMS_VERSION } from '../../src/identity/terms.js';

/** The reader's language (story 12-01): `User.locale`, its `PATCH`, sign-up and the access token's claim. */
const PASS = 'lecture8';
/** This file's own prefix: test files sharing the database clean up only their own users. */
const PREFIX = 'locale-';
const fresh = emailWith(PREFIX);
/** One address per label for the whole file (`emailWith` draws a new one per call). */
const addresses = new Map<string, string>();
const email = (label: string) => {
  if (!addresses.has(label)) addresses.set(label, fresh(label));
  return addresses.get(label)!;
};

/** `name=value` pairs of the auth cookies a response sets, ready to send back. */
function cookiesOf(res: request.Response): string {
  return setCookies(res)
    .map((line) => line.split(';')[0]!)
    .filter((pair) => /^(access_token|refresh_token|signed_in)=./.test(pair))
    .join('; ');
}

/** The claims of the access token a response sets (read, not verified: the web's proxy reads it so). */
function accessClaims(res: request.Response): Record<string, unknown> {
  const pair = setCookies(res).find((line) => line.startsWith('access_token='));
  if (!pair) throw new Error('no access token');
  const token = pair.split(';')[0]!.slice('access_token='.length);
  return JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()) as Record<string, unknown>;
}

describe('/v1/me locale: the reader’s language (story 12-01)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailSender)
      .useValue(new FakeMailSender())
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: { email: { startsWith: PREFIX, endsWith: '@example.com' } },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  const register = (label: string, acceptLanguage?: string) => {
    const req = http().post('/v1/auth/register');
    if (acceptLanguage) req.set('accept-language', acceptLanguage);
    return req.send({ name: 'Aïcha Ngono', email: email(label), password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
  };
  const login = (label: string) =>
    http().post('/v1/auth/login').send({ email: email(label), password: PASS }).expect(200);

  it('sign-up stores the locale of the page that signed up (Accept-Language), French otherwise', async () => {
    const en = await register('signup-en', 'en-GB,en;q=0.9');
    expect(en.body.locale).toBe('en');
    expect(accessClaims(en).locale).toBe('en');
    const fr = await register('signup-fr', 'fr');
    expect(fr.body.locale).toBe('fr');
    const none = await register('signup-none');
    expect(none.body.locale).toBe('fr');
    const other = await register('signup-de', 'de-DE');
    expect(other.body.locale).toBe('fr');
    expect((await prisma.user.findUniqueOrThrow({ where: { email: email('signup-en') } })).locale).toBe('en');
  });

  it('sign-up as the web sends it: the page’s locale in the body wins over the browser’s Accept-Language (review 12-01 P1)', async () => {
    // A French (or German) phone signing up on /en: the browser's header is French, the page English.
    for (const [label, browser] of [['web-en-fr', 'fr-FR,fr;q=0.9'], ['web-en-de', 'de-DE,en;q=0.9']] as const) {
      const res = await http()
        .post('/v1/auth/register')
        .set('accept-language', browser)
        .send({ name: 'Aïcha Ngono', email: email(label), password: PASS, locale: 'en', acceptTerms: true, termsVersion: TERMS_VERSION })
        .expect(201);
      expect(res.body.locale).toBe('en');
      expect(accessClaims(res).locale).toBe('en');
      expect((await prisma.user.findUniqueOrThrow({ where: { email: email(label) } })).locale).toBe('en');
    }
    // And the other way round: an English browser on /fr is recorded in French.
    const fr = await http()
      .post('/v1/auth/register')
      .set('accept-language', 'en-GB')
      .send({ name: 'Aïcha Ngono', email: email('web-fr-en'), password: PASS, locale: 'fr', acceptTerms: true, termsVersion: TERMS_VERSION })
      .expect(201);
    expect(fr.body.locale).toBe('fr');
  });

  it('a sign-up locale that is not fr or en is refused: 400, no account', async () => {
    for (const locale of ['de', null, 3]) {
      const res = await http()
        .post('/v1/auth/register')
        .send({ name: 'Aïcha Ngono', email: email('bad-locale'), password: PASS, locale, acceptTerms: true, termsVersion: TERMS_VERSION })
        .expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
    }
    expect(await prisma.user.findUnique({ where: { email: email('bad-locale') } })).toBeNull();
  });

  it('patch locale: alone or with a name, saved, returned by GET /v1/me and the session user', async () => {
    const res = await register('patch', 'fr');
    const cookie = cookiesOf(res);
    const patched = await http().patch('/v1/me').set('cookie', cookie).send({ locale: 'en' }).expect(200);
    expect(patched.body.locale).toBe('en');
    expect(patched.body.name).toBe('Aïcha Ngono');
    expect((await http().get('/v1/me').set('cookie', cookie).expect(200)).body.locale).toBe('en');
    expect((await http().get('/v1/auth/me').set('cookie', cookie).expect(200)).body.locale).toBe('en');

    const both = await http().patch('/v1/me').set('cookie', cookie).send({ name: 'Aïcha Bello', locale: 'fr' }).expect(200);
    expect(both.body).toMatchObject({ name: 'Aïcha Bello', locale: 'fr' });
    // A name alone still renames, the language stays.
    const renamed = await http().patch('/v1/me').set('cookie', cookie).send({ name: 'Aïcha' }).expect(200);
    expect(renamed.body).toMatchObject({ name: 'Aïcha', locale: 'fr' });
  });

  it('patch locale de is refused: 400 VALIDATION_FAILED, an empty body too; signed out 401', async () => {
    const cookie = cookiesOf(await register('refused', 'fr'));
    const de = await http().patch('/v1/me').set('cookie', cookie).send({ locale: 'de' }).expect(400);
    expect(de.body.error.code).toBe('VALIDATION_FAILED');
    const empty = await http().patch('/v1/me').set('cookie', cookie).send({}).expect(400);
    expect(empty.body.error.code).toBe('VALIDATION_FAILED');
    // null is not a language (review 12-01): refused, the account keeps its own.
    const none = await http().patch('/v1/me').set('cookie', cookie).send({ locale: null }).expect(400);
    expect(none.body.error.code).toBe('VALIDATION_FAILED');
    await http().patch('/v1/me').send({ locale: 'en' }).expect(401);
    expect((await prisma.user.findUniqueOrThrow({ where: { email: email('refused') } })).locale).toBe('fr');
  });

  it('sign-in without locale stores the page locale: an account without one gets the page’s language saved by its first PATCH', async () => {
    await register('nolocale', 'fr');
    await prisma.user.update({ where: { email: email('nolocale') }, data: { locale: null } });
    const signedIn = await login('nolocale');
    expect(signedIn.body.locale).toBeNull();
    expect(accessClaims(signedIn).locale).toBeUndefined();
    const cookie = cookiesOf(signedIn);
    await http().patch('/v1/me').set('cookie', cookie).send({ locale: 'en' }).expect(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { email: email('nolocale') } })).locale).toBe('en');
  });

  it('the access token carries the account’s locale, refreshed at the next rotation after a change', async () => {
    const res = await register('claim', 'fr');
    expect(accessClaims(res).locale).toBe('fr');
    const cookie = cookiesOf(res);
    await http().patch('/v1/me').set('cookie', cookie).send({ locale: 'en' }).expect(200);
    expect(accessClaims(await login('claim')).locale).toBe('en');
    const refreshed = await http().post('/v1/auth/refresh').set('cookie', cookie).expect(200);
    expect(accessClaims(refreshed).locale).toBe('en');
  });
});
