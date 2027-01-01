import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { AppLogger } from '../../src/common/logging/app-logger.js';
import { MailSender } from '../../src/common/mail/mail-sender.js';
import { PhoneCodeSender } from '../../src/common/phone-messages/phone-code-sender.js';
import { AccountEmails } from '../../src/identity/account-emails.service.js';
import { HOLDER_NAMES, PAYMENT_PROVIDER } from '../../src/payments/public/index.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { emailWith, FakeMailSender, nextIp, tokenOf } from './account-email-helpers.js';
import { TERMS_VERSION } from '../../src/identity/terms.js';

const PREFIX = 'mail-logs-';
const email = emailWith(PREFIX);
const PROOF = process.env.EDGE_PROXY_SECRET!;

/** Criterion 7, production half: the dev sink half is `src/common/mail/dev-mail-sender.spec.ts`. */
describe('account emails in production mode', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let emails: AccountEmails;
  const mail = new FakeMailSender();
  const lines: string[] = [];
  const saved = {
    NODE_ENV: process.env.NODE_ENV,
    FRONTEND_URL: process.env.FRONTEND_URL,
    TRANSLATION_PROVIDER: process.env.TRANSLATION_PROVIDER,
    DEEPL_API_KEY: process.env.DEEPL_API_KEY,
    SECOND_FACTOR_KEY: process.env.SECOND_FACTOR_KEY,
  };
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    process.env.NODE_ENV = 'production';
    process.env.FRONTEND_URL = 'https://shelf.example.com';
    // Production refuses the fake translator the e2e config sets (story 12-04), and this file translates nothing.
    process.env.TRANSLATION_PROVIDER = '';
    process.env.DEEPL_API_KEY = '';
    // Production refuses to start without the second-factor key (story 10-07); a fixed test key, 32 bytes.
    process.env.SECOND_FACTOR_KEY = Buffer.alloc(32, 7).toString('base64');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailSender)
      .useValue(mail)
      // Production refuses to start without WhatsApp (story 03-02); this file only reads mail logs.
      .overrideProvider(PhoneCodeSender)
      .useValue({ sendCode: () => Promise.resolve({ providerMessageId: null }) })
      // Production refuses the simulated provider (story 08-01); a test never reaches MMGate, and this file pays nothing.
      .overrideProvider(PAYMENT_PROVIDER)
      .useValue({})
      // Nor the v1 identity user of the holder check (story 08-05).
      .overrideProvider(HOLDER_NAMES)
      .useValue({})
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    app.useLogger(new AppLogger((line) => lines.push(line), { format: 'json' }));
    await app.init();
    prisma = app.get(PrismaService);
    emails = app.get(AccountEmails);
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
    for (const [key, value] of Object.entries(saved))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  });

  it('no token or email in production logs', async () => {
    const address = email('aicha');
    const forgot = () =>
      http()
        .post('/v1/auth/password/forgot')
        .set('x-binah-client-ip', nextIp())
        .set('x-binah-edge', PROOF)
        .send({ email: address });
    await http().post('/v1/auth/register').send({ name: 'Aïcha', email: address, password: 'lecture8', acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    await forgot().expect(202);
    await emails.idle();
    const confirmToken = tokenOf(mail.to(address)[0], '/confirm-email');
    const resetToken = tokenOf(mail.to(address)[1], '/reset-password');
    expect(mail.to(address)[1]!.link.startsWith('https://shelf.example.com/fr/reset-password?token=')).toBe(true);

    await http().post('/v1/auth/email/confirm').send({ token: confirmToken }).expect(204);
    await http().post('/v1/auth/password/reset').send({ token: resetToken, password: 'nouveau8' }).expect(204);
    await http().post('/v1/auth/password/reset').send({ token: resetToken, password: 'nouveau8' }).expect(400);
    // A delivery failure is logged, with its code only.
    mail.failing = true;
    await forgot().expect(202);
    await emails.idle();

    const log = lines.join('');
    const failure = lines.map((l) => JSON.parse(l) as Record<string, unknown>).find((r) => r.msg === 'Account email not delivered');
    expect(failure).toMatchObject({ level: 'error', errorCode: 'RESEND_INTERNAL_SERVER_ERROR', status: 500 });
    expect(lines.length).toBeGreaterThan(0);
    for (const secret of [address, address.split('@')[0]!, confirmToken, resetToken]) expect(log).not.toContain(secret);
    expect(log).not.toContain('[mail]');
  });
});
