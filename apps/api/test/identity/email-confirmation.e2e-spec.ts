import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { MailSender } from '../../src/common/mail/mail-sender.js';
import { AccountEmails } from '../../src/identity/account-emails.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { cookieHeader, emailWith, FakeMailSender, nextIp, tokenOf } from './account-email-helpers.js';
import { TERMS_VERSION } from '../../src/identity/terms.js';

const PASS = 'lecture8';
const PREFIX = 'confirm-';
const email = emailWith(PREFIX);
const PROOF = process.env.EDGE_PROXY_SECRET!;

describe('email confirmation: sent at sign-up, resent on request, confirmed by link', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let emails: AccountEmails;
  const mail = new FakeMailSender();
  const http = () => request(app.getHttpServer());

  const register = (address: string) =>
    http().post('/v1/auth/register').send({ name: 'Lectrice', email: address, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
  const me = (cookie: string) => http().get('/v1/auth/me').set('Cookie', cookie).expect(200);
  const confirm = (token: string) => http().post('/v1/auth/email/confirm').send({ token });
  const resend = (cookie: string, ip = nextIp()) =>
    http()
      .post('/v1/auth/email/send-confirmation')
      .set('Cookie', cookie)
      .set('x-binah-client-ip', ip)
      .set('x-binah-edge', PROOF);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailSender)
      .useValue(mail)
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    emails = app.get(AccountEmails);
  });

  beforeEach(() => {
    mail.failing = false;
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

  it('a new account gets a confirmation link; emailVerified turns true once it is followed', async () => {
    const address = email('new');
    const signUp = await register(address);
    expect(signUp.body.emailVerified).toBe(false);
    await emails.idle();
    const sent = mail.to(address);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.subject).toBe('Confirmez votre adresse email');
    // Someone may have signed up with this address: the owner is told to ignore it.
    expect(sent[0]!.text).toContain('Si vous n’avez pas créé ce compte, ignorez cet email.');
    const token = tokenOf(sent[0], '/confirm-email');

    const cookie = cookieHeader(signUp);
    expect((await me(cookie)).body.emailVerified).toBe(false);
    const row = await prisma.oneTimeToken.findFirstOrThrow({ where: { user: { email: address } } });
    expect(row.purpose).toBe('EMAIL_CONFIRMATION');
    expect(row.expiresAt.getTime() - row.createdAt.getTime()).toBe(48 * 3600_000);

    await confirm(token).expect(204);
    expect((await me(cookie)).body.emailVerified).toBe(true);
    // Single use.
    const again = await confirm(token).expect(400);
    expect(again.body.error.code).toBe('CONFIRM_TOKEN_INVALID');
  });

  it('expired or unknown confirmation tokens are refused; a reset token does not confirm', async () => {
    const address = email('stale');
    const signUp = await register(address);
    await emails.idle();
    const token = tokenOf(mail.to(address)[0], '/confirm-email');
    await prisma.oneTimeToken.updateMany({
      where: { user: { email: address } },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    expect((await confirm(token).expect(400)).body.error.code).toBe('CONFIRM_TOKEN_INVALID');
    expect((await confirm('nope').expect(400)).body.error.code).toBe('CONFIRM_TOKEN_INVALID');

    await http()
      .post('/v1/auth/password/forgot')
      .set('x-binah-client-ip', nextIp())
      .set('x-binah-edge', PROOF)
      .send({ email: address })
      .expect(202);
    await emails.idle();
    const reset = tokenOf(mail.to(address).at(-1), '/reset-password');
    expect((await confirm(reset).expect(400)).body.error.code).toBe('CONFIRM_TOKEN_INVALID');
    expect((await me(cookieHeader(signUp))).body.emailVerified).toBe(false);
  });

  it('send-confirmation: signed in only, a new link voids the previous one, nothing once verified', async () => {
    await http().post('/v1/auth/email/send-confirmation').expect(401);
    const address = email('resend');
    const signUp = await register(address);
    const cookie = cookieHeader(signUp);
    await emails.idle();
    const first = tokenOf(mail.to(address)[0], '/confirm-email');

    await resend(cookie).expect(202);
    await emails.idle();
    const second = tokenOf(mail.to(address)[1], '/confirm-email');
    expect((await confirm(first).expect(400)).body.error.code).toBe('CONFIRM_TOKEN_INVALID');
    await confirm(second).expect(204);

    await resend(cookie).expect(202);
    await emails.idle();
    expect(mail.to(address)).toHaveLength(2);
  });

  it('send-confirmation: 429 on the fourth request', async () => {
    const signUp = await register(email('limited'));
    const cookie = cookieHeader(signUp);
    for (let i = 0; i < 3; i++) await resend(cookie).expect(202);
    expect((await resend(cookie).expect(429)).body.error.code).toBe('RATE_LIMITED');
  });

  it('Resend down: the sign-up still succeeds, and the link can be resent later', async () => {
    const address = email('down');
    mail.failing = true;
    const signUp = await register(address);
    await emails.idle();
    expect(mail.to(address)).toHaveLength(0);
    mail.failing = false;
    await resend(cookieHeader(signUp)).expect(202);
    await emails.idle();
    expect(mail.to(address)).toHaveLength(1);
  });
});
