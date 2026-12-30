import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { SYSTEM_ACTOR_ID } from '../src/audit/public/index.js';
import { type MailMessage, MailSender } from '../src/common/mail/mail-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'journal-e2e-';
const PASS = 'journal-pass8';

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
type Line = {
  id: string;
  action: string;
  kind: string | null;
  actor: { type: string; name: string | null };
  subject: { type: string; id: string; name: string | null; openable: boolean };
  reason: string | null;
  changes: { field: string; before: string | null; after: string | null }[];
  createdAt: string;
};

describe('GET /v1/admin/journal (story 10-02): the owner reads who did what, when, why, before and after', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const subjects: string[] = [];
  const storeIds: string[] = [];

  async function account(label: string, role: 'READER' | 'SELLER' | 'ADMIN' = 'READER', name = `Aïcha Ndongo ${label}`): Promise<Account> {
    const email = `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http().post('/v1/auth/register').send({ name, email, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email }, data: { role, emailVerifiedAt: new Date() } });
    // An ADMIN here has given the second factor (story 10-07): this file tests the journal, not the gate.
    if (role === 'ADMIN') await proveSecondFactor(prisma, user.id);
    return { id: user.id, cookie: cookieHeader(res) };
  }

  /** A subject id of this file: every line written here is about one of them, and only them are deleted. */
  function subject(): string {
    const id = randomUUID();
    subjects.push(id);
    return id;
  }

  async function line(data: {
    actorId: string;
    action: string;
    subjectType?: string;
    subjectId: string;
    reason?: string | null;
    before?: object;
    after?: object;
    createdAt?: Date;
  }): Promise<string> {
    const row = await prisma.auditEntry.create({
      data: {
        actorId: data.actorId,
        action: data.action,
        subjectType: data.subjectType ?? 'Store',
        subjectId: data.subjectId,
        reason: data.reason ?? null,
        ...(data.before ? { before: data.before } : {}),
        ...(data.after ? { after: data.after } : {}),
        ...(data.createdAt ? { createdAt: data.createdAt } : {}),
      },
    });
    return row.id;
  }

  const journal = (who: Account, query: Record<string, string> = {}) => http().get('/v1/admin/journal').query(query).set('Cookie', who.cookie);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailSender).useValue(new SilentMail()).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.auditEntry.deleteMany({ where: { subjectId: { in: subjects } } });
    await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX, endsWith: '@example.com' } }, select: { id: true } });
    const userIds = users.map((u) => u.id);
    await prisma.auditEntry.deleteMany({ where: { OR: [{ actorId: { in: userIds } }, { subjectId: { in: userIds } }] } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  it('lists lines newest first with actor labels', async () => {
    const admin = await account('owner', 'ADMIN', 'Landry Owner');
    const seller = await account('seller', 'SELLER', 'Joël Tchoumi');
    const shopId = subject();
    const owner = await prisma.user.findUniqueOrThrow({ where: { id: seller.id } });
    await prisma.store.create({ data: { id: shopId, ownerId: owner.id, name: `${PREFIX}Librairie Le Baobab`, slug: `${PREFIX}${shopId.slice(0, 8)}`, district: 'Bastos', status: 'PENDING' } });
    storeIds.push(shopId);
    const userSubject = seller.id;
    // In the future: newer than any line another test file writes meanwhile.
    const base = Date.UTC(2099, 0, 1);
    await line({ actorId: admin.id, action: 'SHOP_APPROVED', subjectId: shopId, reason: 'Vue sur place', before: { status: 'PENDING' }, after: { status: 'APPROVED' }, createdAt: new Date(base) });
    await line({ actorId: SYSTEM_ACTOR_ID, action: 'PHONE_CALLBACK_DONE', subjectType: 'User', subjectId: userSubject, reason: 'Numéro vérifié par WhatsApp', after: { requestId: randomUUID() }, createdAt: new Date(base + 1000) });
    await line({ actorId: seller.id, action: 'SHOP_PROFILE_CHANGED', subjectId: shopId, before: { tagline: 'Avant' }, after: { tagline: 'Après' }, createdAt: new Date(base + 2000) });

    const res = await journal(admin).expect(200);
    // Only this test's lines: one an interrupted earlier run left in 2099 would tie or interleave (review 1, P3).
    const top = (res.body.items as Line[]).filter((l) => l.subject.id === shopId || l.subject.id === userSubject).slice(0, 3);
    expect(top.map((l) => l.action)).toEqual(['SHOP_PROFILE_CHANGED', 'PHONE_CALLBACK_DONE', 'SHOP_APPROVED']);
    expect(top.map((l) => l.actor)).toEqual([
      { type: 'account', name: 'Joël T.' },
      { type: 'system', name: null },
      { type: 'you', name: null },
    ]);
    expect(top[0]!.subject).toEqual({ type: 'shop', id: shopId, name: `${PREFIX}Librairie Le Baobab`, openable: true });
    expect(top[1]!.subject).toMatchObject({ type: 'account', id: userSubject, name: 'Joël T.' });
    expect(top[2]).toMatchObject({ kind: 'shops', reason: 'Vue sur place', changes: [{ field: 'status', before: 'PENDING', after: 'APPROVED' }] });
    // An internal id (the callback's request) is never shown as a change.
    expect(top[1]!.changes).toEqual([]);
    expect(top[1]!.kind).toBe('callbacks');
  });

  it('keyset pages never repeat a line', async () => {
    const admin = await account('pages', 'ADMIN');
    const shop = subject();
    const start = Date.UTC(2098, 0, 1);
    // 60 lines; i = 9, 10 and 11 at the very same instant, astride the page's end (ranks 49 to 51, newest
    // first): page 1 stops inside the tie, so page 2 rests on the id tie-break (review 1, P2).
    const at = (i: number) => (i >= 9 && i <= 11 ? 10 : i);
    for (let i = 0; i < 60; i += 1)
      await line({ actorId: admin.id, action: 'SHOP_PROFILE_CHANGED', subjectId: shop, after: { tagline: `t${i}` }, createdAt: new Date(start + at(i) * 1000) });

    const first = await journal(admin, { subject: shop }).expect(200);
    expect(first.body.items).toHaveLength(50);
    expect(typeof first.body.nextCursor).toBe('string');
    const tied = Date.parse(new Date(start + 10_000).toISOString());
    expect((first.body.items as Line[]).filter((l) => Date.parse(l.createdAt) === tied)).toHaveLength(2);
    // A line written between the two pages (the newest) is not on page 2.
    await line({ actorId: admin.id, action: 'SHOP_PROFILE_CHANGED', subjectId: shop, after: { tagline: 'late' }, createdAt: new Date(start + 99_000) });
    const next = await journal(admin, { subject: shop, cursor: first.body.nextCursor as string }).expect(200);
    expect(next.body.items).toHaveLength(10);
    expect((next.body.items as Line[]).filter((l) => Date.parse(l.createdAt) === tied)).toHaveLength(1);
    expect(next.body.nextCursor).toBeNull();
    const ids = [...(first.body.items as Line[]), ...(next.body.items as Line[])].map((l) => l.id);
    expect(new Set(ids).size).toBe(60);
    const times = [...(first.body.items as Line[]), ...(next.body.items as Line[])].map((l) => Date.parse(l.createdAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));

    await journal(admin, { subject: shop, cursor: 'not-a-cursor' }).expect(400);
  });

  it('filters by kind and refuses an unknown kind', async () => {
    const admin = await account('kinds', 'ADMIN');
    const shop = subject();
    await line({ actorId: admin.id, action: 'SHOP_APPROVED', subjectId: shop, before: { status: 'PENDING' }, after: { status: 'APPROVED' } });
    await line({ actorId: admin.id, action: 'SHOP_CHECK_SEEN', subjectId: shop, after: { check: 'NIU' } });
    await line({ actorId: admin.id, action: 'PHONE_CALLBACK_DONE', subjectType: 'User', subjectId: shop, after: { requestId: randomUUID() } });
    await line({ actorId: admin.id, action: 'SOMETHING_NEW', subjectId: shop });

    const shops = await journal(admin, { subject: shop, kind: 'shops' }).expect(200);
    expect((shops.body.items as Line[]).map((l) => l.action).sort()).toEqual(['SHOP_APPROVED', 'SHOP_CHECK_SEEN']);
    const all = await journal(admin, { subject: shop }).expect(200);
    expect((all.body.items as Line[]).find((l) => l.action === 'SOMETHING_NEW')).toMatchObject({ kind: null });

    const refused = await journal(admin, { kind: 'nope' }).expect(400);
    expect(refused.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('reader, seller and signed out get 404: the guichet is not there for them (story 10-07)', async () => {
    const reader = await account('reader');
    const seller = await account('seller2', 'SELLER');
    expect((await journal(reader).expect(404)).body.error.code).toBe('NOT_FOUND');
    await journal(seller).expect(404);
    await http().get('/v1/admin/journal').expect(404);
  });

  it('masks a phone number and names a deleted account « Compte supprimé »', async () => {
    const admin = await account('phones', 'ADMIN');
    const gone = await account('gone');
    await prisma.user.update({ where: { id: gone.id }, data: { deletedAt: new Date(), name: 'Compte supprimé' } });
    const when = new Date(Date.UTC(2097, 0, 1));
    subjects.push(gone.id);
    await line({ actorId: gone.id, action: 'PHONE_CALLBACK_REQUESTED', subjectType: 'User', subjectId: gone.id, before: { phone: '+237690000012', requestId: randomUUID() }, after: { phone: '+237699112233' }, createdAt: when });

    const res = await journal(admin, { subject: gone.id }).expect(200);
    const [only] = res.body.items as Line[];
    expect(only!.actor).toEqual({ type: 'deleted', name: null });
    expect(only!.subject).toMatchObject({ type: 'account', name: null });
    expect(only!.changes).toEqual([{ field: 'phone', before: '+237 6•• •• •• 12', after: '+237 6•• •• •• 33' }]);
    expect(JSON.stringify(res.body)).not.toContain('690000012');
    expect(JSON.stringify(res.body)).not.toContain('699112233');
  });
});
