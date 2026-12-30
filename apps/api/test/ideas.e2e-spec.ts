import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { type MailMessage, MailSender } from '../src/common/mail/mail-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'ideas-e2e-';
const PASS = 'idees-pass8';
const IDEA = 'Pouvoir réserver un livre pour samedi';

/** No account email leaves the test (deleting an account tells the old address). */
class SilentMail extends MailSender {
  send(_message: MailMessage): Promise<void> {
    return Promise.resolve();
  }
}

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown;
  const list = Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]).join('; ');
}

type Account = { id: string; cookie: string };

describe('/v1/ideas and /v1/admin/ideas (story 10-01): an account sends an idea, the owner reads it', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  /** Accounts deleted here: anonymised, their email no longer carries the prefix. */
  const deletedIds: string[] = [];
  const savedLimit = process.env.IDEA_ACCOUNT_LIMIT;

  async function account(label: string, role: 'READER' | 'SELLER' | 'ADMIN' = 'READER', name = `Aïcha Ndongo ${label}`): Promise<Account> {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name, email, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role, emailVerifiedAt: new Date() } });
    if (role === 'ADMIN') await proveSecondFactor(prisma, user.id);
    return { id: user.id, cookie: cookieHeader(res) };
  }

  const send = (who: Account | null, body: Record<string, unknown>) => {
    const req = http().post('/v1/ideas');
    return (who ? req.set('Cookie', who.cookie) : req).send(body);
  };

  beforeAll(async () => {
    // This file runs the real daily cap (the suite may raise it for load scripts).
    delete process.env.IDEA_ACCOUNT_LIMIT;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailSender)
      .useValue(new SilentMail())
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX, endsWith: '@example.com' } }, select: { id: true } });
    const userIds = [...users.map((u) => u.id), ...deletedIds];
    await prisma.idea.deleteMany({ where: { OR: [{ authorId: { in: userIds } }, { text: { startsWith: PREFIX } }] } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
    if (savedLimit !== undefined) process.env.IDEA_ACCOUNT_LIMIT = savedLimit;
  });

  it('reader sends an idea: one row with their id, role READER, their language and page /help; the text is trimmed', async () => {
    const reader = await account('sends');
    await prisma.user.update({ where: { id: reader.id }, data: { locale: 'fr' } });
    const res = await send(reader, { text: `  ${IDEA}   `, page: '/help' }).expect(201);
    const rows = await prisma.idea.findMany({ where: { authorId: reader.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: res.body.id, authorId: reader.id, role: 'READER', locale: 'fr', text: IDEA, page: '/help', readAt: null });
  });

  it('a seller sends with role SELLER; the same text again within a minute answers the same idea (one row)', async () => {
    const seller = await account('seller', 'SELLER');
    const first = await send(seller, { text: 'Voir mes ventes par semaine', page: '/help' }).expect(201);
    const again = await send(seller, { text: 'Voir mes ventes par semaine', page: '/help' }).expect(201);
    expect(again.body.id).toBe(first.body.id);
    expect(await prisma.idea.findMany({ where: { authorId: seller.id }, select: { role: true } })).toEqual([{ role: 'SELLER' }]);
  });

  it('refuses short, long and sixth idea: 400 VALIDATION_FAILED for 9 or 1 001 characters, 429 RATE_LIMITED for the 6th of the day; no row', async () => {
    const reader = await account('bounds');
    for (const text of ['x'.repeat(9), 'x'.repeat(1001), '   neuf car  ', 42, undefined])
      expect((await send(reader, { text, page: '/help' }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect(await prisma.idea.count({ where: { authorId: reader.id } })).toBe(0);

    // The cap counts every attempt of the day: the 5 refused above are spent; a fresh account sends 5.
    const busy = await account('busy');
    for (let i = 1; i <= 5; i++) await send(busy, { text: `Idée numéro ${i} pour la boutique`, page: '/help' }).expect(201);
    const sixth = await send(busy, { text: 'Idée numéro 6 pour la boutique', page: '/help' }).expect(429);
    expect(sixth.body.error.code).toBe('RATE_LIMITED');
    expect(sixth.body.error.details).toEqual({ limit: 'perUserIdea' });
    expect(await prisma.idea.count({ where: { authorId: busy.id } })).toBe(5);
  });

  it('the page is a path of the site, never a host; text with HTML or a link is kept as text', async () => {
    const reader = await account('page');
    for (const page of ['https://evil.example/help', '//evil.example', 'help', 'x'.repeat(201)])
      expect((await send(reader, { text: 'Une idée assez longue', page }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    await send(reader, { text: 'Un lien <a href="https://x.example">ici</a>' }).expect(201);
    expect(await prisma.idea.findFirst({ where: { authorId: reader.id }, select: { text: true, page: true } })).toEqual({
      text: 'Un lien <a href="https://x.example">ici</a>',
      page: null,
    });
  });

  it('signed out gets 401 and nothing is written', async () => {
    const before = await prisma.idea.count();
    expect((await send(null, { text: `${PREFIX}idée hors session`, page: '/help' }).expect(401)).body.error.code).toBe('UNAUTHENTICATED');
    expect(await prisma.idea.count()).toBe(before);
  });

  it('reader and seller cannot read or mark: the guichet is a 404 to them (story 10-07), and nothing changes', async () => {
    const author = await account('target');
    const { id } = (await send(author, { text: 'Une idée à ne pas toucher', page: '/help' }).expect(201)).body as { id: string };
    for (const role of ['READER', 'SELLER'] as const) {
      const other = await account(`no-${role.toLowerCase()}`, role);
      await http().get('/v1/admin/ideas').set('Cookie', other.cookie).expect(404);
      await http().get('/v1/admin/ideas/unread-count').set('Cookie', other.cookie).expect(404);
      await http().post(`/v1/admin/ideas/${id}/read`).set('Cookie', other.cookie).expect(404);
    }
    await http().get('/v1/admin/ideas').expect(404);
    await http().get('/v1/admin/ideas/unread-count').expect(404);
    expect((await prisma.idea.findUniqueOrThrow({ where: { id } })).readAt).toBeNull();
  });

  it('admin lists unread first and marks read once: newest first, first name and initial, never email; 404 for an unknown id', async () => {
    const admin = await account('desk', 'ADMIN');
    const author = await account('author', 'READER', 'Aïcha Ndongo');
    const ids: string[] = [];
    for (const text of ['Première idée du lecteur', 'Deuxième idée du lecteur', 'Troisième idée du lecteur']) {
      ids.push(((await send(author, { text, page: '/help' }).expect(201)).body as { id: string }).id);
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    await prisma.idea.update({ where: { id: ids[0] }, data: { readAt: new Date() } });

    const list = async (state?: string) =>
      (await http().get(`/v1/admin/ideas${state ? `?state=${state}` : ''}`).set('Cookie', admin.cookie).expect(200)).body as {
        items: { id: string; readAt: string | null; author: { name: string | null; deleted: boolean }; role: string; text: string }[];
        unreadCount: number;
      };
    const unreadInDb = () => prisma.idea.count({ where: { readAt: null } });

    const all = await list();
    const mine = all.items.filter((item) => ids.includes(item.id)).map((item) => item.id);
    expect(mine).toEqual([ids[2], ids[1], ids[0]]);
    const firstRead = all.items.findIndex((item) => item.readAt !== null);
    expect(all.items.slice(0, firstRead === -1 ? undefined : firstRead).every((item) => item.readAt === null)).toBe(true);
    expect(all.unreadCount).toBe(await unreadInDb());
    const row = all.items.find((item) => item.id === ids[2])!;
    expect(row).toMatchObject({ author: { name: 'Aïcha N.', deleted: false }, role: 'READER', text: 'Troisième idée du lecteur' });
    expect(JSON.stringify(all)).not.toMatch(/@example\.com/);

    const unread = await list('unread');
    expect(unread.items.every((item) => item.readAt === null)).toBe(true);
    expect(unread.items.map((item) => item.id)).not.toContain(ids[0]);

    const before = await unreadInDb();
    await http().post(`/v1/admin/ideas/${ids[1]}/read`).set('Cookie', admin.cookie).expect(204);
    const readAt = (await prisma.idea.findUniqueOrThrow({ where: { id: ids[1] } })).readAt;
    await http().post(`/v1/admin/ideas/${ids[1]!.toUpperCase()}/read`).set('Cookie', admin.cookie).expect(204);
    expect((await prisma.idea.findUniqueOrThrow({ where: { id: ids[1] } })).readAt).toEqual(readAt);
    expect((await list()).unreadCount).toBe(before - 1);
    // The tab count is a count-only route (review 10-01), equal to the list's.
    const count = (await http().get('/v1/admin/ideas/unread-count').set('Cookie', admin.cookie).expect(200)).body as { unreadCount: number };
    expect(count).toEqual({ unreadCount: before - 1 });

    for (const id of [randomUUID(), 'not-a-uuid'])
      expect((await http().post(`/v1/admin/ideas/${id}/read`).set('Cookie', admin.cookie).expect(404)).body.error.code).toBe('IDEA_NOT_FOUND');
  });

  it('deleted author keeps the idea anonymous: the row stays without author, the guichet reads « Compte supprimé »', async () => {
    const admin = await account('desk-deleted', 'ADMIN');
    const author = await account('leaves');
    const { id } = (await send(author, { text: 'Une idée qui reste après moi', page: '/help' }).expect(201)).body as { id: string };
    await http().delete('/v1/me').set('Cookie', author.cookie).send({ confirmation: 'SUPPRIMER', current: PASS }).expect(204);
    deletedIds.push(author.id);
    expect(await prisma.idea.findUniqueOrThrow({ where: { id }, select: { authorId: true, text: true } })).toEqual({
      authorId: null,
      text: 'Une idée qui reste après moi',
    });
    const body = (await http().get('/v1/admin/ideas').set('Cookie', admin.cookie).expect(200)).body as { items: { id: string; author: unknown }[] };
    expect(body.items.find((item) => item.id === id)?.author).toEqual({ name: null, deleted: true });
    // The idea was cleaned by text: it has no author any more.
    await prisma.idea.update({ where: { id }, data: { text: `${PREFIX}Une idée qui reste après moi` } });
  });
});
