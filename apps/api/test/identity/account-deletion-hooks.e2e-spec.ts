import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { MailSender } from '../../src/common/mail/mail-sender.js';
import { AccountEmails } from '../../src/identity/account-emails.service.js';
import { AccountDeletionHooks } from '../../src/identity/public/index.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { FakeMailSender, setCookies } from './account-email-helpers.js';
import { createWork } from '../fixtures/works.js';
import { TERMS_VERSION } from '../../src/identity/terms.js';

const PREFIX = 'deletion-hooks-';
const READER_PASS = 'lecture8';

/**
 * Account deletion (02-06) runs the hooks other modules registered (story 06-06) inside its own
 * transaction: a hook that fails rolls the whole deletion back, the shelf's rows included.
 */
describe('DELETE /v1/me with AccountDeletionHooks', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const mail = new FakeMailSender();
  const http = () => request(app.getHttpServer());
  /** Only this file's reader makes the extra hook fail; every other deletion passes through. */
  let failFor: string | null = null;
  let storeId: string;
  let bookId: string;
  let listingId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailSender)
      .useValue(mail)
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    // Registered before init, so it runs before the shelf's own hook: the failure comes first,
    // and the shelf's rows must survive anyway (one transaction).
    app.get(AccountDeletionHooks).register(async (tx, userId) => {
      await tx.user.update({ where: { id: userId }, data: { name: 'écrit par le hook' } });
      if (userId === failFor) throw new Error('a module could not clean up');
    });
    await app.init();
    prisma = app.get(PrismaService);
    const store = await prisma.store.create({ data: { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, name: 'Hooks e2e', district: 'Akwa' } });
    const book = await createWork(prisma, { slug: `${PREFIX}${randomUUID().slice(0, 8)}`, title: 'Ville cruelle', author: 'Eza Boto' });
    storeId = store.id;
    bookId = book.id;
    listingId = (await prisma.listing.create({ data: { bookId, editionId: book.editionId, storeId, priceXaf: 3000, condition: 'GOOD', quantity: 1 } })).id;
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX, endsWith: '@example.com' } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    await prisma.shelfItem.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.listing.deleteMany({ where: { storeId } });
    await prisma.book.delete({ where: { id: bookId } });
    await prisma.store.delete({ where: { id: storeId } });
    await app.close();
  });

  it('a failing hook rolls the whole deletion back: account, sessions and kept copies unchanged', async () => {
    const email = `${PREFIX}${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name: 'Aïcha Ngono', email, password: READER_PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const cookie = setCookies(res).map((c) => c.split(';')[0]).join('; ');
    const user = await prisma.user.findUniqueOrThrow({ where: { email }, select: { id: true } });
    await http().put(`/v1/shelf/${listingId}`).set('Cookie', cookie).expect(201);
    const sessions = await prisma.session.count({ where: { userId: user.id } });
    failFor = user.id;

    await http().delete('/v1/me').set('Cookie', cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(500);

    expect(await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { name: true, email: true, deletedAt: true } })).toEqual({
      name: 'Aïcha Ngono',
      email,
      deletedAt: null,
    });
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(sessions);
    expect(await prisma.shelfItem.count({ where: { userId: user.id } })).toBe(1);
    // Still signed in, and nobody was told the account is gone.
    await http().get('/v1/auth/me').set('Cookie', cookie).expect(200);
    await app.get(AccountEmails).idle();
    expect(mail.to(email).filter((m) => /supprim/i.test(m.subject))).toEqual([]);
  });
});
