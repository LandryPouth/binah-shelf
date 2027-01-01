import { randomUUID } from 'node:crypto';
import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { mailRetry } from '../src/common/mail/deliver-later.js';
import { type MailMessage, MailSender } from '../src/common/mail/mail-sender.js';
import type { UserRole } from '../src/identity/public/index.js';
import { PhoneCallbacks } from '../src/phone-verification/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ShopReviewService } from '../src/shops/public/index.js';
import { cookieHeader, FakeMailSender } from './identity/account-email-helpers.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { TERMS_VERSION } from '../src/identity/public/index.js';

/** This file's own prefix: users and shops it creates start with it and are deleted by it. */
const PREFIX = 'e2e-review-';
const PASS = 'lecture8';
const email = (label: string) => `${PREFIX}${label}-${randomUUID().slice(0, 8)}@example.com`;
const freshPhone = () => `+2376${String(Math.floor(Math.random() * 1e8)).padStart(8, '0').replace(/(0000|9999)$/, '1234')}`;
const shopName = (label: string) => `${PREFIX}${label} ${randomUUID().slice(0, 6)}`;

const PROFILE = {
  tagline: 'Librairie de quartier : littérature africaine, jeunesse et nouveautés.',
  address: 'Rue 1.839, en face de la pharmacie',
  specialities: ['LITTERATURE_AFRICAINE', 'JEUNESSE'],
  activityType: 'SHOP_WITH_PREMISES',
};
const REASON = 'Le numéro ne répond pas et le RCCM est illisible.';
const NOTE = 'Précisez le repère : quelle pharmacie ?';

type Account = { id: string; name: string; email: string; cookie: string; phone: string };

describe('the guichet (story 03-04): refuse, ask for a change, checks, callbacks', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const mail = new FakeMailSender();
  const http = () => request(app.getHttpServer());
  const deletedIds: string[] = [];

  async function account(label: string, role: UserRole = 'READER'): Promise<Account> {
    const address = email(label);
    const name = `${PREFIX}${label}`;
    const res = await http().post('/v1/auth/register').send({ name, email: address, password: PASS, acceptTerms: true, termsVersion: TERMS_VERSION }).expect(201);
    const user = await prisma.user.update({ where: { email: address }, data: { role, emailVerifiedAt: new Date() } });
    if (role === 'ADMIN') await proveSecondFactor(prisma, user.id);
    const phone = freshPhone();
    const at = new Date();
    await prisma.phoneVerification.create({
      data: { userId: user.id, phoneE164: phone, codeHash: 'a'.repeat(64), createdAt: at, expiresAt: at, consumedAt: at, verifiedAt: at },
    });
    return { id: user.id, name, email: address, cookie: cookieHeader(res), phone };
  }

  /** A complete application sent PENDING by `owner`; `activityType` overrides the profile's. */
  async function pending(owner: Account, label: string, extra: Record<string, unknown> = {}): Promise<string> {
    const body = { ...PROFILE, name: shopName(label), city: 'YAOUNDE', district: 'Bastos', ...extra };
    const created = await http().post('/v1/shop-application').set('Cookie', owner.cookie).send(body).expect(201);
    await http().post('/v1/shop-application/submit').set('Cookie', owner.cookie).send({ phone: owner.phone }).expect(200);
    return created.body.id as string;
  }

  const desk = (path: string) => `/v1/admin/shop-applications${path}`;
  const refuse = (id: string, cookie: string, reason?: unknown) =>
    http().post(desk(`/${id}/refuse`)).set('Cookie', cookie).send(reason === undefined ? {} : { reason });
  const askChanges = (id: string, cookie: string, note?: unknown) =>
    http().post(desk(`/${id}/request-changes`)).set('Cookie', cookie).send(note === undefined ? {} : { note });
  const approve = (id: string, cookie: string, body: Record<string, unknown> = {}) => http().post(desk(`/${id}/approve`)).set('Cookie', cookie).send(body);
  const tick = (id: string, check: string, cookie: string, seen = true) => http().put(desk(`/${id}/checks/${check}`)).set('Cookie', cookie).send({ seen });
  const detail = (id: string, cookie: string) => http().get(desk(`/${id}`)).set('Cookie', cookie);
  const queue = async (cookie: string) => (await http().get(desk('')).set('Cookie', cookie).expect(200)).body.items as Record<string, unknown>[];
  const decisionMails = (to: string) => mail.to(to).filter((m) => new URL(m.link).pathname === '/fr/sell/onboarding');
  const status = async (id: string) => (await prisma.store.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;

  /** Deletes `who`'s account as they would, from « Mon compte » (02-06). */
  const deleteAccount = async (who: Account) => {
    await http().delete('/v1/me').set('Cookie', who.cookie).send({ confirmation: 'SUPPRIMER', current: PASS }).expect(204);
    deletedIds.push(who.id);
  };

  /**
   * Holds every caller of `method` on `target` until `count` of them reached it, then lets them all
   * go: two requests are forced through the same step at once, whatever the scheduler does.
   */
  function barrier<T extends object>(target: T, method: keyof T & string, count = 2) {
    const original = (target[method] as (...args: unknown[]) => Promise<unknown>).bind(target);
    let arrived = 0;
    let open!: () => void;
    const gate = new Promise<void>((resolve) => (open = resolve));
    return vi.spyOn(target, method as never).mockImplementation((async (...args: unknown[]) => {
      const result = await original(...args);
      if (++arrived >= count) open();
      await gate;
      return result;
    }) as never);
  }

  /** A callback request as story 03-02 journals it. */
  const callbackRequest = (who: Account, phone: string, createdAt = new Date()) =>
    prisma.auditEntry.create({
      data: { actorId: who.id, action: 'PHONE_CALLBACK_REQUESTED', subjectType: 'User', subjectId: who.id, after: { phone }, createdAt },
    });

  async function cleanUp(): Promise<void> {
    const users = await prisma.user.findMany({ where: { email: { startsWith: PREFIX } }, select: { id: true } });
    const userIds = [...users.map((u) => u.id), ...deletedIds];
    const shops = await prisma.store.findMany({ where: { ownerId: { in: userIds } }, select: { id: true } });
    const shopIds = shops.map((s) => s.id);
    await prisma.auditEntry.deleteMany({ where: { subjectId: { in: [...shopIds, ...userIds] } } });
    await prisma.store.deleteMany({ where: { id: { in: shopIds } } });
    await prisma.phoneVerification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }

  beforeAll(async () => {
    // The second try of a failed email comes at once here (30 s in the app).
    mailRetry.delayMs = 0;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailSender).useValue(mail).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    await cleanUp();
  });

  afterEach(() => {
    mail.failing = false;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
  });

  it('refusal needs a reason, journals it, emails the owner', async () => {
    const owner = await account('refused');
    const admin = await account('refuser', 'ADMIN');
    const id = await pending(owner, 'Refusée');

    for (const reason of [undefined, '', 'Trop bref', '   Neuf car.   ', 'x'.repeat(501), 'Un motif ‮caché ici', 42])
      expect((await refuse(id, admin.cookie, reason).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect(await status(id)).toBe('PENDING');

    const res = await refuse(id, admin.cookie, `  ${REASON}  `).expect(200);
    expect(res.body).toMatchObject({ id, status: 'REFUSED' });
    const row = await prisma.store.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: 'REFUSED', reviewNote: REASON, reviewedById: admin.id });
    const lines = await prisma.auditEntry.findMany({ where: { subjectId: id } });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ action: 'SHOP_REFUSED', actorId: admin.id, reason: REASON, before: { status: 'PENDING' }, after: { status: 'REFUSED' } });
    const sent = decisionMails(owner.email);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain(REASON);

    // The owner reads the reason on /sell/onboarding.
    expect((await http().get('/v1/shop-application').set('Cookie', owner.cookie).expect(200)).body).toMatchObject({ status: 'REFUSED', reviewNote: REASON });
    // A second decision is 409: the row refreshes.
    expect((await refuse(id, admin.cookie, REASON).expect(409)).body.error.code).toBe('NOT_PENDING');
  });

  it('a reason with HTML is kept as text, and escaped in the email', async () => {
    const owner = await account('html');
    const admin = await account('html-desk', 'ADMIN');
    const id = await pending(owner, 'Html');
    const reason = '<a href="https://exemple.cm">Voir ici</a> <script>x</script>';
    await refuse(id, admin.cookie, reason).expect(200);
    const message = decisionMails(owner.email)[0]!;
    expect(message.html).not.toContain('<script>');
    expect(message.html).toContain('&lt;script&gt;');
    expect((await detail(id, admin.cookie).expect(200)).body.history[0].reason).toBe(reason);
  });

  it('change request round trip', async () => {
    const owner = await account('changes');
    const admin = await account('changes-desk', 'ADMIN');
    const id = await pending(owner, 'À Revoir');

    expect((await askChanges(id, admin.cookie).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    await askChanges(id, admin.cookie, NOTE).expect(200);
    expect(await status(id)).toBe('CHANGES_REQUESTED');
    expect(decisionMails(owner.email)).toHaveLength(1);
    expect((await queue(admin.cookie)).map((r) => r.id)).not.toContain(id);

    const mine = await http().get('/v1/shop-application').set('Cookie', owner.cookie).expect(200);
    expect(mine.body).toMatchObject({ status: 'CHANGES_REQUESTED', reviewNote: NOTE });
    await http().patch('/v1/shop-application').set('Cookie', owner.cookie).send({ address: 'Rue 1.839, pharmacie du Soleil' }).expect(200);
    await http().post('/v1/shop-application/submit').set('Cookie', owner.cookie).send({ phone: owner.phone }).expect(200);

    // Back in the queue, with the previous note and its date (décidé par l'humain le 02/12).
    expect((await queue(admin.cookie)).map((r) => r.id)).toContain(id);
    const shown = (await detail(id, admin.cookie).expect(200)).body;
    expect(shown).toMatchObject({ status: 'PENDING', address: 'Rue 1.839, pharmacie du Soleil', reviewedAt: null });
    expect(shown.previousNote.note).toBe(NOTE);
    expect(Date.parse(shown.previousNote.at)).toBe(Date.parse(shown.history[0].at));
    expect(shown.history).toEqual([{ decision: 'CHANGES_REQUESTED', at: expect.any(String), by: admin.name, reason: NOTE, check: null }]);
    // A change request is decided once: the owner edits, not the admin (a tick needs PENDING).
  });

  it('a tick while a change is requested is 409; the ticks of a round end with it (décidé par l’humain le 02/12)', async () => {
    const owner = await account('rounds');
    const admin = await account('rounds-desk', 'ADMIN');
    const id = await pending(owner, 'Deux Tours');
    await tick(id, 'IDENTITY', admin.cookie).expect(200);
    await askChanges(id, admin.cookie, NOTE).expect(200);
    expect((await tick(id, 'RCCM', admin.cookie).expect(409)).body.error.code).toBe('NOT_PENDING');

    await http().post('/v1/shop-application/submit').set('Cookie', owner.cookie).send({ phone: owner.phone }).expect(200);
    // Sent again: no tick counts, in the queue as in the detail; the history keeps the old one.
    expect((await queue(admin.cookie)).find((r) => r.id === id)!.checks).toEqual([
      { check: 'IDENTITY', seen: false },
      { check: 'RCCM', seen: false },
    ]);
    const shown = (await detail(id, admin.cookie).expect(200)).body;
    expect(shown.checks[0]).toEqual({ check: 'IDENTITY', seen: false, seenAt: null, seenBy: null });
    expect(shown.history.map((h: { decision: string; check: string | null }) => [h.decision, h.check])).toEqual([
      ['CHECK_SEEN', 'IDENTITY'],
      ['CHANGES_REQUESTED', null],
    ]);
    expect(shown.history[0]).toMatchObject({ by: admin.name, at: expect.any(String) });
    // Ticked again in the new round: one more line, seen.
    await tick(id, 'IDENTITY', admin.cookie).expect(200);
    expect((await detail(id, admin.cookie).expect(200)).body.checks[0]).toMatchObject({ seen: true, seenBy: admin.name });
    expect(await prisma.auditEntry.count({ where: { subjectId: id, action: 'SHOP_CHECK_SEEN' } })).toBe(2);
  });

  it('a refused owner applies again, history kept', async () => {
    const owner = await account('again');
    const admin = await account('again-desk', 'ADMIN');
    const id = await pending(owner, 'Encore');

    // Only a refused application is reopened.
    expect((await http().post('/v1/shop-application/reopen').set('Cookie', owner.cookie).expect(409)).body.error.code).toBe('NOT_REFUSED');
    await refuse(id, admin.cookie, REASON).expect(200);
    const reopened = await http().post('/v1/shop-application/reopen').set('Cookie', owner.cookie).expect(200);
    expect(reopened.body).toMatchObject({ id, status: 'DRAFT', reviewNote: REASON });
    await http().patch('/v1/shop-application').set('Cookie', owner.cookie).send({ tagline: 'Une phrase plus juste.' }).expect(200);
    await http().post('/v1/shop-application/submit').set('Cookie', owner.cookie).send({ phone: owner.phone }).expect(200);
    expect(await status(id)).toBe('PENDING');

    await approve(id, admin.cookie, { note: 'Vue sur place.' }).expect(200);
    const shown = (await detail(id, admin.cookie).expect(200)).body;
    expect(shown.history.map((h: { decision: string }) => h.decision)).toEqual(['REFUSED', 'REOPENED', 'APPROVED']);
    expect(shown.history[1]).toMatchObject({ by: owner.name, reason: null });
    expect(shown.history[2]).toMatchObject({ by: admin.name, reason: 'Vue sur place.' });
    // No reopening without an application, or another account's.
    const stranger = await account('again-stranger');
    expect((await http().post('/v1/shop-application/reopen').set('Cookie', stranger.cookie).expect(404)).body.error.code).toBe('NO_APPLICATION');
    await http().post('/v1/shop-application/reopen').expect(401);
  });

  it('approval survives a mail failure, logged without the address', async () => {
    const owner = await account('mail-down');
    const admin = await account('mail-down-desk', 'ADMIN');
    const id = await pending(owner, 'Sans Mail');
    const errors = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const send = vi.spyOn(mail, 'send');
    mail.failing = true;

    await approve(id, admin.cookie).expect(200);
    expect(await status(id)).toBe('APPROVED');
    expect(await prisma.auditEntry.count({ where: { subjectId: id, action: 'SHOP_APPROVED' } })).toBe(1);
    // Tried twice, then logged once (after the answer: the email never holds it).
    await vi.waitFor(() => expect(errors.mock.calls.filter(([message]) => message === 'Shop decision email not delivered')).toHaveLength(1));
    expect(send.mock.calls.filter(([m]) => m.to === owner.email)).toHaveLength(2);
    const logged = errors.mock.calls.filter(([message]) => message === 'Shop decision email not delivered');
    expect(logged).toHaveLength(1);
    expect(logged[0]![1]).toMatchObject({ decision: 'APPROVED', shopId: id, errorCode: 'RESEND_INTERNAL_SERVER_ERROR' });
    expect(JSON.stringify(logged)).not.toContain(owner.email);
  });

  it('a provider that hangs never holds the decision (review P3-8)', async () => {
    const owner = await account('mail-slow');
    const admin = await account('mail-slow-desk', 'ADMIN');
    const id = await pending(owner, 'Mail Lent');
    let release!: () => void;
    const hung = new Promise<void>((resolve) => (release = resolve));
    const send = vi.spyOn(mail, 'send').mockImplementation(async (message: MailMessage) => {
      await hung;
      mail.sent.push(message);
    });
    const started = Date.now();
    await refuse(id, admin.cookie, REASON).expect(200);
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(await status(id)).toBe('REFUSED');
    expect(send).toHaveBeenCalledOnce();
    expect(decisionMails(owner.email)).toHaveLength(0);
    release();
    await vi.waitFor(() => expect(decisionMails(owner.email)).toHaveLength(1));
  });

  it('the approval note: optional, at most 500 characters of plain text, emailed with the approval', async () => {
    const owner = await account('note');
    const admin = await account('note-desk', 'ADMIN');
    const id = await pending(owner, 'Avec Note');
    for (const note of ['x'.repeat(501), 'Une note\u0007 avec une cloche', 'Un motif ‮caché ici', 42])
      expect((await approve(id, admin.cookie, { note }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect(await status(id)).toBe('PENDING');
    await approve(id, admin.cookie, { note: 'Vue sur place, bienvenue.' }).expect(200);
    const sent = decisionMails(owner.email);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toContain('Vue sur place, bienvenue.');
    // Story 08-05: the name the approval saw, kept for the holder of a payout number.
    expect((await prisma.store.findUniqueOrThrow({ where: { id } })).ownerNameAtApproval).toBe(owner.name);
  });

  it('the approval records only the name the admin saw: renamed meanwhile, 409 and nothing approved (story 08-05, review 2)', async () => {
    const owner = await account('seen-name');
    const admin = await account('seen-name-desk', 'ADMIN');
    const id = await pending(owner, 'Nom Vu');
    const shown = (await detail(id, admin.cookie).expect(200)).body.owner.name as string;
    await http().patch('/v1/me').set('Cookie', owner.cookie).send({ name: 'Paul Mbarga' }).expect(200);
    expect((await approve(id, admin.cookie, { ownerName: shown }).expect(409)).body.error.code).toBe('OWNER_NAME_CHANGED');
    expect(await status(id)).toBe('PENDING');
    expect(decisionMails(owner.email)).toHaveLength(0);
    await approve(id, admin.cookie, { ownerName: 'Paul Mbarga' }).expect(200);
    expect((await prisma.store.findUniqueOrThrow({ where: { id } })).ownerNameAtApproval).toBe('Paul Mbarga');
  });

  it('an owner whose account is in English hears the decision in English, under /en/ (story 12-02)', async () => {
    const owner = await account('english');
    await prisma.user.update({ where: { id: owner.id }, data: { locale: 'en' } });
    const admin = await account('english-desk', 'ADMIN');
    const id = await pending(owner, 'In English');
    await approve(id, admin.cookie, { note: 'Seen on site.' }).expect(200);
    // The decision is the one email under /en/sell/onboarding; the account's own (confirmation) goes apart.
    const english = () => mail.to(owner.email).filter((m) => new URL(m.link).pathname === '/en/sell/onboarding');
    await vi.waitFor(() => expect(english()).toHaveLength(1));
    expect(decisionMails(owner.email)).toHaveLength(0);
    const [sent] = english();
    const { name } = await prisma.store.findUniqueOrThrow({ where: { id }, select: { name: true } });
    expect(sent!.subject).toBe(`Your shop ${name} is approved`);
    expect(sent!.text).toContain('Note from the team: “Seen on site.”');
    expect(sent!.text).toContain('Open my bookseller space: ');
    expect(sent!.html).toContain('<html lang="en">');
    expect(new URL(sent!.link).pathname).toBe('/en/sell/onboarding');
    expect(sent!.locale).toBe('en');
  });

  it('a reason or note over 500 characters counted as the database counts it (code points) is 400', async () => {
    // 251 characters for validator.js `isLength` (it skips a U+FE0F after a character), 502 for
    // Postgres `char_length`: the 500 of `SHOP_REVIEW_RULES`, counted like 03-07's review notes.
    const long = 'a\uFE0F'.repeat(251);
    const owner = await account('len');
    const admin = await account('len-desk', 'ADMIN');
    const id = await pending(owner, 'Longue');
    expect((await approve(id, admin.cookie, { note: long }).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect((await refuse(id, admin.cookie, long).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect((await askChanges(id, admin.cookie, long).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect(await status(id)).toBe('PENDING');
  });

  it('a seed shop (no owner) is no application: 404 on the detail, a decision and a tick', async () => {
    const admin = await account('seed-desk', 'ADMIN');
    const seed = await prisma.store.findFirstOrThrow({ where: { ownerId: null }, select: { id: true, status: true } });
    expect((await detail(seed.id, admin.cookie).expect(404)).body.error.code).toBe('APPLICATION_NOT_FOUND');
    expect((await refuse(seed.id, admin.cookie, REASON).expect(404)).body.error.code).toBe('APPLICATION_NOT_FOUND');
    expect((await tick(seed.id, 'IDENTITY', admin.cookie).expect(404)).body.error.code).toBe('APPLICATION_NOT_FOUND');
    expect(await status(seed.id)).toBe(seed.status);
    expect(await prisma.auditEntry.count({ where: { subjectId: seed.id } })).toBe(0);
  });

  it('review routes answer 404 to anyone but an admin (story 10-07)', async () => {
    const reader = await account('outsider');
    const seller = await account('seller', 'SELLER');
    const owner = await account('owner');
    const id = await pending(owner, 'Fermée');
    const callback = await callbackRequest(owner, owner.phone);
    const routes = [
      () => http().get(desk('')),
      () => http().get(desk(`/${id}`)),
      () => http().post(desk(`/${id}/approve`)).send({}),
      () => http().post(desk(`/${id}/refuse`)).send({ reason: REASON }),
      () => http().post(desk(`/${id}/request-changes`)).send({ note: NOTE }),
      () => http().put(desk(`/${id}/checks/IDENTITY`)).send({ seen: true }),
      () => http().get('/v1/admin/callback-requests'),
      () => http().post(`/v1/admin/callback-requests/${callback.id}/done`),
    ];
    for (const route of routes) {
      // The guichet hides itself (story 10-07): 404 to the signed-out and to every other role.
      expect((await route().expect(404)).body.error.code).toBe('NOT_FOUND');
      for (const who of [reader, seller, owner]) expect((await route().set('Cookie', who.cookie).expect(404)).body.error.code).toBe('NOT_FOUND');
    }
    expect(await status(id)).toBe('PENDING');
    expect(await prisma.auditEntry.count({ where: { subjectId: { in: [id, owner.id] }, action: { not: 'PHONE_CALLBACK_REQUESTED' } } })).toBe(0);
  });

  it('an admin never decides on, nor ticks, their own application (décidé par l’humain le 02/12)', async () => {
    const self = await account('self', 'ADMIN');
    const other = await account('self-other', 'ADMIN');
    const id = await pending(self, 'La Mienne');

    const mine = (await queue(self.cookie)).find((r) => r.id === id);
    expect(mine).toMatchObject({ ownedByYou: true });
    expect((await queue(other.cookie)).find((r) => r.id === id)).toMatchObject({ ownedByYou: false });
    expect((await detail(id, self.cookie).expect(200)).body.ownedByYou).toBe(true);

    for (const call of [
      () => approve(id, self.cookie),
      () => refuse(id, self.cookie, REASON),
      () => askChanges(id, self.cookie, NOTE),
      () => tick(id, 'IDENTITY', self.cookie),
    ])
      expect((await call().expect(403)).body.error.code).toBe('OWN_APPLICATION');
    expect(await status(id)).toBe('PENDING');
    expect(await prisma.auditEntry.count({ where: { subjectId: id } })).toBe(0);

    // Another admin can.
    await tick(id, 'IDENTITY', other.cookie).expect(200);
    await approve(id, other.cookie).expect(200);
  });

  it('a signed-out admin cookie is refused', async () => {
    const admin = await account('signed-out', 'ADMIN');
    const owner = await account('signed-out-owner');
    const id = await pending(owner, 'Déconnexion');
    await http().get(desk('')).set('Cookie', admin.cookie).expect(200);
    await http().post('/v1/auth/logout').set('Cookie', admin.cookie).expect(204);
    // The old access cookie, still within its 15 minutes: its session is revoked (02-06's guard).
    // The guichet answers it as it answers anyone signed out: 404 (story 10-07).
    expect((await http().get(desk('')).set('Cookie', admin.cookie).expect(404)).body.error.code).toBe('NOT_FOUND');
    await refuse(id, admin.cookie, REASON).expect(404);
    expect(await status(id)).toBe('PENDING');
  });

  it('checks are ticked with who and when, only those of the shop’s kind', async () => {
    const owner = await account('checks');
    const admin = await account('checks-desk', 'ADMIN');
    const id = await pending(owner, 'Stand', { activityType: 'MARKET_STAND' });

    const row = (await queue(admin.cookie)).find((r) => r.id === id);
    expect(row).toMatchObject({
      activityType: 'MARKET_STAND',
      phoneVerified: true,
      ownerDeleted: false,
      checks: [
        { check: 'IDENTITY', seen: false },
        { check: 'STAND_PHOTO', seen: false },
      ],
    });
    expect((await tick(id, 'RCCM', admin.cookie).expect(400)).body.error.code).toBe('CHECK_NOT_APPLICABLE');
    expect((await tick(id, 'NOPE', admin.cookie).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    await http().put(desk(`/${id}/checks/IDENTITY`)).set('Cookie', admin.cookie).send({ seen: 'oui' }).expect(400);

    const ticked = (await tick(id, 'IDENTITY', admin.cookie).expect(200)).body.checks;
    expect(ticked[0]).toMatchObject({ check: 'IDENTITY', seen: true, seenBy: admin.name });
    expect(ticked[0].seenAt).not.toBeNull();
    // Twice: one line. Then cleared.
    await tick(id, 'IDENTITY', admin.cookie).expect(200);
    expect(await prisma.auditEntry.count({ where: { subjectId: id, action: 'SHOP_CHECK_SEEN' } })).toBe(1);
    await tick(id, 'STAND_PHOTO', admin.cookie).expect(200);
    const cleared = (await tick(id, 'IDENTITY', admin.cookie, false).expect(200)).body.checks;
    expect(cleared).toEqual([
      { check: 'IDENTITY', seen: false, seenAt: null, seenBy: null },
      { check: 'STAND_PHOTO', seen: true, seenAt: expect.any(String), seenBy: admin.name },
    ]);
    expect((await queue(admin.cookie)).find((r) => r.id === id)!.checks).toEqual([
      { check: 'IDENTITY', seen: false },
      { check: 'STAND_PHOTO', seen: true },
    ]);
    // The detail: every field, the owner's email and the full number, for the admin only.
    const shown = (await detail(id, admin.cookie).expect(200)).body;
    expect(shown).toMatchObject({ id, activityType: 'MARKET_STAND', tagline: PROFILE.tagline, phone: owner.phone, owner: { name: owner.name, email: owner.email, deleted: false } });
    expect(shown.checks[1]).toMatchObject({ check: 'STAND_PHOTO', seen: true, seenBy: admin.name });
    // Once decided, no tick.
    await refuse(id, admin.cookie, REASON).expect(200);
    expect((await tick(id, 'IDENTITY', admin.cookie).expect(409)).body.error.code).toBe('NOT_PENDING');
    // Unknown ids: 404.
    for (const unknown of [randomUUID(), 'pas-un-uuid']) {
      expect((await detail(unknown, admin.cookie).expect(404)).body.error.code).toBe('APPLICATION_NOT_FOUND');
      expect((await refuse(unknown, admin.cookie, REASON).expect(404)).body.error.code).toBe('APPLICATION_NOT_FOUND');
    }
  });

  it('two admins deciding at once: one wins, the other is 409', async () => {
    const owner = await account('race');
    const one = await account('race-one', 'ADMIN');
    const two = await account('race-two', 'ADMIN');
    const id = await pending(owner, 'Course');
    // Both read the application PENDING before either writes: only the conditional update decides.
    const held = barrier(app.get(ShopReviewService), 'pendingOf' as never);
    const answers = await Promise.all([refuse(id, one.cookie, REASON), askChanges(id, two.cookie, NOTE)]);
    expect(held).toHaveBeenCalledTimes(2);
    expect(answers.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(answers.find((r) => r.status === 409)!.body.error.code).toBe('NOT_PENDING');
    expect(await prisma.auditEntry.count({ where: { subjectId: id } })).toBe(1);
    expect(decisionMails(owner.email)).toHaveLength(1);
  });

  it('an owner who deletes their account: the application is refused by the platform, its number and address cleared (décidé par l’humain le 02/12)', async () => {
    const owner = await account('gone');
    const admin = await account('gone-desk', 'ADMIN');
    const id = await pending(owner, 'Fantôme');
    await tick(id, 'IDENTITY', admin.cookie).expect(200);
    const decisionsSent = () => mail.sent.filter((m) => new URL(m.link).pathname === '/fr/sell/onboarding').length;
    const before = decisionsSent();
    await deleteAccount(owner);

    const row = await prisma.store.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: 'REFUSED', phone: null, address: null, reviewNote: 'Compte supprimé', reviewedById: null });
    expect((await queue(admin.cookie)).map((r) => r.id)).not.toContain(id);
    const shown = (await detail(id, admin.cookie).expect(200)).body;
    expect(shown.owner).toEqual({ name: '', email: null, deleted: true });
    expect(shown.history.at(-1)).toMatchObject({ decision: 'REFUSED', by: null, reason: 'Compte supprimé' });
    expect(shown.phoneVerified).toBe(false);
    // Nothing left to decide, and no email to the address that is gone.
    expect((await approve(id, admin.cookie).expect(409)).body.error.code).toBe('NOT_PENDING');
    expect(decisionsSent()).toBe(before);

    // A draft is refused the same way; an approved shop stays as it is (not this story's).
    const drafting = await account('gone-draft');
    const draftId = (await http().post('/v1/shop-application').set('Cookie', drafting.cookie).send({ ...PROFILE, name: shopName('Brouillon'), city: 'YAOUNDE', district: 'Bastos' }).expect(201)).body.id as string;
    await deleteAccount(drafting);
    expect(await status(draftId)).toBe('REFUSED');
    const seller = await account('gone-seller');
    const approvedId = await pending(seller, 'Validée');
    await approve(approvedId, admin.cookie).expect(200);
    await deleteAccount(seller);
    expect(await prisma.store.findUniqueOrThrow({ where: { id: approvedId } })).toMatchObject({ status: 'APPROVED', phone: seller.phone });
  });

  it('« Numéro WhatsApp vérifié » is the owner’s verification of that number, not a number on file', async () => {
    const owner = await account('unverified');
    const admin = await account('unverified-desk', 'ADMIN');
    const id = await pending(owner, 'Sans Preuve');
    expect((await queue(admin.cookie)).find((r) => r.id === id)!.phoneVerified).toBe(true);
    // The verification gone (as a deleted account's): the number stays, the mark goes.
    await prisma.phoneVerification.deleteMany({ where: { userId: owner.id } });
    expect((await queue(admin.cookie)).find((r) => r.id === id)!.phoneVerified).toBe(false);
    expect((await detail(id, admin.cookie).expect(200)).body).toMatchObject({ phone: owner.phone, phoneVerified: false });
  });

  it('callback request marked done', async () => {
    const reader = await account('callback');
    const replaced = await account('callback-replaced');
    const admin = await account('callback-desk', 'ADMIN');
    const request1 = await callbackRequest(reader, reader.phone);
    const old = await callbackRequest(replaced, freshPhone(), new Date(Date.now() - 60_000));
    const newer = await callbackRequest(replaced, replaced.phone);

    const list = async () => (await http().get('/v1/admin/callback-requests').set('Cookie', admin.cookie).expect(200)).body.items as Record<string, string>[];
    const open = await list();
    const mine = open.find((r) => r.id === request1.id);
    expect(mine).toMatchObject({ name: reader.name, phone: reader.phone, phoneMasked: expect.stringMatching(/^\+237 6•• •• •• \d\d$/) });
    // Another number the same day replaced the first request: only the newer is listed.
    expect(open.map((r) => r.id)).toContain(newer.id);
    expect(open.map((r) => r.id)).not.toContain(old.id);

    await http().post(`/v1/admin/callback-requests/${request1.id}/done`).set('Cookie', admin.cookie).expect(204);
    expect((await list()).map((r) => r.id)).not.toContain(request1.id);
    const done = await prisma.auditEntry.findFirstOrThrow({ where: { action: 'PHONE_CALLBACK_DONE', subjectId: reader.id } });
    expect(done).toMatchObject({ actorId: admin.id, subjectType: 'User', after: { requestId: request1.id } });

    expect((await http().post(`/v1/admin/callback-requests/${request1.id}/done`).set('Cookie', admin.cookie).expect(409)).body.error.code).toBe('CALLBACK_CLOSED');
    expect((await http().post(`/v1/admin/callback-requests/${old.id}/done`).set('Cookie', admin.cookie).expect(409)).body.error.code).toBe('CALLBACK_CLOSED');
    for (const unknown of [randomUUID(), 'pas-un-uuid'])
      expect((await http().post(`/v1/admin/callback-requests/${unknown}/done`).set('Cookie', admin.cookie).expect(404)).body.error.code).toBe('CALLBACK_NOT_FOUND');
    // Two « Fait » at once, both past the request's lookup before either locks: one line.
    const held = barrier(app.get(PhoneCallbacks), 'requestOf' as never);
    const [a, b] = await Promise.all([
      http().post(`/v1/admin/callback-requests/${newer.id}/done`).set('Cookie', admin.cookie),
      http().post(`/v1/admin/callback-requests/${newer.id}/done`).set('Cookie', admin.cookie),
    ]);
    expect(held).toHaveBeenCalledTimes(2);
    expect([a.status, b.status].sort((x, y) => x - y)).toEqual([204, 409]);
    expect(await prisma.auditEntry.count({ where: { action: 'PHONE_CALLBACK_DONE', subjectId: replaced.id } })).toBe(1);
  });

  it('a request made after « Fait » is open, even written in the same instant as it (review P3-11)', async () => {
    const reader = await account('callback-again');
    const admin = await account('callback-again-desk', 'ADMIN');
    const at = new Date(Date.now() - 60_000);
    const first = await callbackRequest(reader, reader.phone, at);
    await http().post(`/v1/admin/callback-requests/${first.id}/done`).set('Cookie', admin.cookie).expect(204);
    const done = await prisma.auditEntry.findFirstOrThrow({ where: { action: 'PHONE_CALLBACK_DONE', subjectId: reader.id } });
    // The new request carries the very timestamp of « Fait »: closing is by name, never by date.
    const again = await callbackRequest(reader, reader.phone, done.createdAt);
    const open = (await http().get('/v1/admin/callback-requests').set('Cookie', admin.cookie).expect(200)).body.items as { id: string }[];
    expect(open.map((r) => r.id)).toContain(again.id);
    expect(open.map((r) => r.id)).not.toContain(first.id);
    await http().post(`/v1/admin/callback-requests/${again.id}/done`).set('Cookie', admin.cookie).expect(204);
  });
});
