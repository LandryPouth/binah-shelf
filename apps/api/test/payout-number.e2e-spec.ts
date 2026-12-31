import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { type MailMessage, MailSender } from '../src/common/mail/mail-sender.js';
import { PhoneCodeSender, type SentCode } from '../src/common/phone-messages/phone-code-sender.js';
import { type SentMessage, WhatsAppMessageSender, type WhatsAppMessageTemplate, type WhatsAppLanguage } from '../src/common/phone-messages/whatsapp-message-sender.js';
import { HOLDER_NAMES, type HolderNames, PayoutHolderChecks, payoutNumberReady } from '../src/payments/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld, READER_PASS } from './fixtures/cart-world.js';
import { proveSecondFactor } from './fixtures/second-factor.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'payout-e2e-';
const HOUR = 3_600_000;
const REASON = 'Appel à la boutique : le numéro est bien celui de la propriétaire.';

/** The codes as they left, by number: the only place a test reads one. */
class CodesBox extends PhoneCodeSender {
  readonly sent: { phone: string; code: string }[] = [];
  sendCode(phoneE164: string, code: string): Promise<SentCode> {
    this.sent.push({ phone: phoneE164, code });
    return Promise.resolve({ providerMessageId: `wamid.payout-code-${randomUUID()}` });
  }
}

class WhatsAppBox extends WhatsAppMessageSender {
  readonly sent: { phone: string; template: WhatsAppMessageTemplate; params: readonly string[] }[] = [];
  send(phoneE164: string, template: WhatsAppMessageTemplate, _language: WhatsAppLanguage, params: readonly string[]): Promise<SentMessage> {
    this.sent.push({ phone: phoneE164, template, params });
    return Promise.resolve({ providerMessageId: `wamid.payout-msg-${randomUUID()}` });
  }
  sendText(): Promise<SentMessage> {
    return Promise.reject(new Error('not used'));
  }
}

class MailBox extends MailSender {
  readonly sent: MailMessage[] = [];
  send(message: MailMessage): Promise<void> {
    this.sent.push(message);
    return Promise.resolve();
  }
}

/** A 9-digit MTN number of its own (the cap of 5 codes an hour counts every account), not ending like a script. */
function freshNumber(last = '0'): string {
  return `67${String(randomInt(0, 1_000_000)).padStart(6, '0')}${last}`;
}
const e164 = (msisdn: string) => `+237${msisdn}`;
const masked = (msisdn: string) => `+237 6•• •• •• ${msisdn.slice(-2)}`;

describe('a shop’s verified payout number (story 08-05)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const codes = new CodesBox();
  const whatsapp = new WhatsAppBox();
  const mail = new MailBox();
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  const adminIds: string[] = [];
  const deleted: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PhoneCodeSender)
      .useValue(codes)
      .overrideProvider(WhatsAppMessageSender)
      .useValue(whatsapp)
      .overrideProvider(MailSender)
      .useValue(mail)
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterEach(() => vi.restoreAllMocks());

  afterAll(async () => {
    const stores = await prisma.store.findMany({ where: { slug: { startsWith: PREFIX } }, select: { id: true } });
    const storeIds = stores.map((s) => s.id);
    const rows = await prisma.payoutNumber.findMany({ where: { storeId: { in: storeIds } }, select: { id: true } });
    await prisma.notification.deleteMany({ where: { refType: 'PayoutNumber', refId: { in: rows.map((r) => r.id) } } });
    await prisma.payoutNumber.deleteMany({ where: { storeId: { in: storeIds } } });
    await prisma.auditEntry.deleteMany({ where: { OR: [{ subjectType: 'Store', subjectId: { in: storeIds } }, { actorId: { in: adminIds } }] } });
    await world.cleanUp(deleted);
    await app.close();
  });

  /** « Page 237 » with its owner « Marie Ngono » (the simulated holder is « NGONO MARIE »). */
  async function sellerShop(label: string, name = 'Marie Ngono') {
    const owner = await world.reader(`owner-${label}`);
    const user = await prisma.user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date(), name } });
    const shop = await world.shop(`Page 237 ${label}`);
    await prisma.store.update({ where: { id: shop.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id } });
    return { owner: { ...owner, email: user.email }, shop };
  }

  async function adminAccount(label: string, proven = true) {
    const admin = await world.reader(`admin-${label}`);
    await prisma.user.update({ where: { id: admin.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
    if (proven) await proveSecondFactor(prisma, admin.id);
    adminIds.push(admin.id);
    return admin;
  }

  const seller = (cookie: string) => ({
    read: () => http().get('/v1/seller/payout-number').set('Cookie', cookie),
    submit: (phone: string) => http().post('/v1/seller/payout-number').set('Cookie', cookie).send({ phone }),
    resend: (id: string) => http().post(`/v1/seller/payout-number/${id}/code`).set('Cookie', cookie).send(),
    verify: (id: string, code: string) => http().post(`/v1/seller/payout-number/${id}/verification`).set('Cookie', cookie).send({ code }),
    answer: (id: string, confirm: boolean) => http().post(`/v1/seller/payout-number/${id}/answer`).set('Cookie', cookie).send({ confirm }),
    cancel: (id: string) => http().post(`/v1/seller/payout-number/${id}/cancel`).set('Cookie', cookie).send(),
  });
  const desk = (cookie: string) => ({
    list: () => http().get('/v1/admin/payout-numbers').set('Cookie', cookie),
    decide: (id: string, body: object) => http().post(`/v1/admin/payout-numbers/${id}/decision`).set('Cookie', cookie).send(body),
  });

  const codeFor = (msisdn: string) => codes.sent.filter((c) => c.phone === e164(msisdn)).at(-1)!.code;
  const wrong = (code: string) => (code === '000000' ? '111111' : '000000');
  const ready = (storeId: string) => prisma.$transaction((tx) => payoutNumberReady(tx, storeId));
  const rowsOf = (storeId: string) => prisma.payoutNumber.findMany({ where: { storeId }, orderBy: { createdAt: 'asc' } });
  const journal = (storeId: string) => prisma.auditEntry.findMany({ where: { subjectType: 'Store', subjectId: storeId, action: { startsWith: 'PAYOUT_NUMBER' } }, orderBy: [{ createdAt: 'asc' }, { action: 'asc' }] });
  const actions = async (storeId: string) => (await journal(storeId)).map((l) => l.action).sort();
  /** Moves a confirmed number back by `ms`: the database's clock decides, so the row moves, not the clock. */
  const age = (id: string, ms: number) =>
    prisma.$executeRaw`UPDATE "PayoutNumber" SET "confirmedAt" = "confirmedAt" - ${ms} * interval '1 millisecond', "activeFrom" = "activeFrom" - ${ms} * interval '1 millisecond' WHERE "id" = ${id}::uuid`;

  /** Submit and type the code: the row's id, at the holder's question (or still being checked). */
  async function proven(cookie: string, msisdn: string) {
    const asked = await seller(cookie).submit(msisdn).expect(200);
    const id = asked.body.pending.id as string;
    const typed = await seller(cookie).verify(id, codeFor(msisdn)).expect(200);
    return { id, body: typed.body };
  }
  async function confirmed(cookie: string, msisdn: string) {
    const { id } = await proven(cookie, msisdn);
    const res = await seller(cookie).answer(id, true).expect(200);
    return { id, body: res.body };
  }

  it('AC1: the first number: code, holder’s name, « Oui » → active at once, one PAYOUT_NUMBER_SET line, masked everywhere', async () => {
    const { owner, shop } = await sellerShop('ac1');
    const msisdn = freshNumber();
    expect((await seller(owner.cookie).read().expect(200)).body).toEqual({ active: null, pending: null, refused: null });

    const asked = await seller(owner.cookie).submit(`${msisdn.slice(0, 1)} ${msisdn.slice(1, 3)} ${msisdn.slice(3)}`).expect(200);
    expect(asked.body.pending).toMatchObject({ step: 'CODE', operator: 'MTN', phoneMasked: masked(msisdn), holderName: null });
    const id = asked.body.pending.id as string;
    expect(await ready(shop.id)).toBeNull();

    await seller(owner.cookie).verify(id, wrong(codeFor(msisdn))).expect(422).expect((r) => expect(r.body.error.code).toBe('CODE_INVALID'));
    const typed = await seller(owner.cookie).verify(id, codeFor(msisdn)).expect(200);
    expect(typed.body.pending).toMatchObject({ id, step: 'CONFIRM', holderName: 'NGONO MARIE' });
    expect(await ready(shop.id)).toBeNull();
    // Spent once.
    await seller(owner.cookie).verify(id, codeFor(msisdn)).expect(409).expect((r) => expect(r.body.error.code).toBe('PAYOUT_NUMBER_STALE'));

    const done = await seller(owner.cookie).answer(id, true).expect(200);
    expect(done.body).toMatchObject({ pending: null, active: { id, phoneMasked: masked(msisdn), holderName: 'NGONO MARIE' } });
    expect(await ready(shop.id)).toEqual({ payoutNumberId: id, operator: 'MTN', msisdn });
    expect(await actions(shop.id)).toEqual(['PAYOUT_NUMBER_SET']);
    const written = JSON.stringify(await journal(shop.id));
    expect(written).not.toContain(msisdn);
    expect(written).not.toContain('NGONO');
    for (const res of [asked, typed, done]) expect(JSON.stringify(res.body)).not.toContain(msisdn);
    await vi.waitFor(() => expect(mail.sent.filter((m) => m.to === owner.email && m.link.includes('/seller/settings'))).toHaveLength(1));
    // The first number has no old number to tell.
    expect(whatsapp.sent.filter((m) => m.template === 'payout_number_changing' && m.phone === e164(msisdn))).toEqual([]);
  });

  it('AC2: « Non » → NEEDS_OWNER, nobody can be paid, the admin sees it; refused with a reason; the same number again goes back to the admin, whose « oui » activates it', async () => {
    const { owner, shop } = await sellerShop('ac2');
    const admin = await adminAccount('ac2');
    const msisdn = freshNumber();
    const { id } = await proven(owner.cookie, msisdn);
    const no = await seller(owner.cookie).answer(id, false).expect(200);
    expect(no.body.pending).toMatchObject({ id, step: 'REVIEW' });
    expect(await ready(shop.id)).toBeNull();
    expect(await actions(shop.id)).toEqual([]);

    const listed = (await desk(admin.cookie).list().expect(200)).body.items.find((i: { id: string }) => i.id === id);
    expect(listed).toMatchObject({ storeName: 'Page 237 ac2', ownerName: 'Marie Ngono', phone: e164(msisdn), holderName: 'NGONO MARIE', reason: 'SHOP_REJECTED', change: false, currentPhoneMasked: null });

    await desk(admin.cookie).decide(id, { confirm: false, reason: 'court' }).expect(400);
    await desk(admin.cookie).decide(id, { confirm: false, reason: REASON }).expect(200);
    const refused = await seller(owner.cookie).read().expect(200);
    expect(refused.body).toMatchObject({ active: null, pending: null, refused: { phoneMasked: masked(msisdn), reason: REASON } });
    expect((await rowsOf(shop.id))[0]).toMatchObject({ status: 'REFUSED', holderName: null });
    expect(await actions(shop.id)).toEqual(['PAYOUT_NUMBER_DECIDED']);
    await desk(admin.cookie).decide(id, { confirm: true, reason: REASON }).expect(409).expect((r) => expect(r.body.error.code).toBe('PAYOUT_NUMBER_ALREADY_DECIDED'));

    // Refused before: the matching name is not enough any more. (Past the 60 s of the same number.)
    await prisma.phoneVerification.updateMany({ where: { userId: owner.id }, data: { createdAt: new Date(Date.now() - 2 * 60_000) } });
    const again = await proven(owner.cookie, msisdn);
    const held = await seller(owner.cookie).answer(again.id, true).expect(200);
    expect(held.body.pending).toMatchObject({ step: 'REVIEW' });
    expect(await ready(shop.id)).toBeNull();
    await desk(admin.cookie).decide(again.id, { confirm: true, reason: REASON }).expect(200);
    expect(await ready(shop.id)).toEqual({ payoutNumberId: again.id, operator: 'MTN', msisdn });
    expect(await actions(shop.id)).toEqual(['PAYOUT_NUMBER_DECIDED', 'PAYOUT_NUMBER_DECIDED', 'PAYOUT_NUMBER_SET']);
  });

  it('another name than the account’s: « Oui » is not enough, the admin decides; an admin cannot decide their own shop', async () => {
    const { owner, shop } = await sellerShop('name', 'Brice Mballa');
    const { id } = await proven(owner.cookie, freshNumber());
    expect((await seller(owner.cookie).answer(id, true).expect(200)).body.pending.step).toBe('REVIEW');
    expect(await ready(shop.id)).toBeNull();
    expect((await rowsOf(shop.id))[0]).toMatchObject({ status: 'NEEDS_OWNER', reviewReason: 'NAME_MISMATCH', confirmedByShopAt: expect.any(Date), activeFrom: null });

    await prisma.user.update({ where: { id: owner.id }, data: { role: 'ADMIN' } });
    await proveSecondFactor(prisma, owner.id);
    adminIds.push(owner.id);
    await desk(owner.cookie).decide(id, { confirm: true, reason: REASON }).expect(409).expect((r) => expect(r.body.error.code).toBe('OWN_SHOP'));
    expect(await ready(shop.id)).toBeNull();
  });

  it('AC3: a change waits 72 h: the old number is paid, told on WhatsApp and by email; after 72 h the new one is paid', async () => {
    const { owner, shop } = await sellerShop('ac3');
    const [before, after] = [freshNumber(), freshNumber()];
    const first = await confirmed(owner.cookie, before);
    mail.sent.length = 0;
    const changed = await confirmed(owner.cookie, after);
    expect(changed.body).toMatchObject({ active: { id: first.id, phoneMasked: masked(before) }, pending: { id: changed.id, step: 'SCHEDULED', phoneMasked: masked(after) } });
    const row = await prisma.payoutNumber.findUniqueOrThrow({ where: { id: changed.id } });
    expect(row).toMatchObject({ status: 'SCHEDULED', change: true, replacesId: first.id });
    expect(row.activeFrom!.getTime() - row.confirmedAt!.getTime()).toBe(72 * HOUR);
    // The database's clock, not the request's.
    const [measured] = await prisma.$queryRaw<{ drift: number }[]>`SELECT abs(extract(epoch FROM (clock_timestamp() AT TIME ZONE 'UTC') + interval '72 hours' - ${row.activeFrom}::timestamp))::float AS "drift"`;
    expect(measured!.drift).toBeLessThan(30);
    expect(await ready(shop.id)).toMatchObject({ payoutNumberId: first.id, msisdn: before });
    expect(await actions(shop.id)).toEqual(['PAYOUT_NUMBER_CHANGED', 'PAYOUT_NUMBER_SET']);

    const told = () => whatsapp.sent.filter((m) => m.template === 'payout_number_changing' && m.params[0] === 'Page 237 ac3');
    await vi.waitFor(() => expect(told().map((n) => n.phone)).toEqual([e164(before)]));
    const notices = told();
    expect(JSON.stringify(notices[0]!.params)).not.toContain(after);
    expect(mail.sent.filter((m) => m.to === owner.email)).toHaveLength(1);
    expect(mail.sent.at(-1)!.text).not.toContain(after);

    // While it waits, no other number: cancel first.
    await seller(owner.cookie).submit(freshNumber()).expect(409).expect((r) => expect(r.body.error.code).toBe('PAYOUT_NUMBER_CHANGE_PENDING'));

    await age(changed.id, 72 * HOUR - 60_000);
    expect(await ready(shop.id)).toMatchObject({ msisdn: before });
    await age(changed.id, 60_000);
    expect(await ready(shop.id)).toEqual({ payoutNumberId: changed.id, operator: 'MTN', msisdn: after });
    expect((await seller(owner.cookie).read().expect(200)).body).toMatchObject({ active: { id: changed.id, phoneMasked: masked(after) }, pending: null });
    // Too late to cancel.
    await seller(owner.cookie).cancel(changed.id).expect(409).expect((r) => expect(r.body.error.code).toBe('PAYOUT_NUMBER_ALREADY_ACTIVE'));
    await seller(owner.cookie).submit(after).expect(409).expect((r) => expect(r.body.error.code).toBe('PAYOUT_NUMBER_UNCHANGED'));
    expect(await ready(shop.id)).toMatchObject({ msisdn: after });
  });

  it('AC3: a cancel before the 72 h stops the change', async () => {
    const { owner, shop } = await sellerShop('cancel');
    const [before, after] = [freshNumber(), freshNumber()];
    const first = await confirmed(owner.cookie, before);
    const changed = await confirmed(owner.cookie, after);
    const res = await seller(owner.cookie).cancel(changed.id).expect(200);
    expect(res.body).toMatchObject({ active: { id: first.id }, pending: null });
    await age(changed.id, 73 * HOUR);
    expect(await ready(shop.id)).toMatchObject({ msisdn: before });
    expect((await rowsOf(shop.id))[1]).toMatchObject({ status: 'CANCELLED', holderName: null, cancelledAt: expect.any(Date) });
    expect(await actions(shop.id)).toEqual(['PAYOUT_NUMBER_CANCELLED', 'PAYOUT_NUMBER_CHANGED', 'PAYOUT_NUMBER_SET']);
  });

  it('a new number mid-flow voids the code and the holder check of the earlier one', async () => {
    const { owner, shop } = await sellerShop('midflow');
    const [one, two, three] = [freshNumber(), freshNumber(), freshNumber()];
    const a = (await seller(owner.cookie).submit(one).expect(200)).body.pending.id as string;
    const b = (await seller(owner.cookie).submit(two).expect(200)).body.pending.id as string;
    await seller(owner.cookie).verify(a, codeFor(one)).expect(409).expect((r) => expect(r.body.error.code).toBe('PAYOUT_NUMBER_STALE'));
    // The first number's code proves nothing about the second.
    if (codeFor(one) !== codeFor(two)) await seller(owner.cookie).verify(b, codeFor(one)).expect(422);
    await seller(owner.cookie).verify(b, codeFor(two)).expect(200);
    const c = (await seller(owner.cookie).submit(three).expect(200)).body.pending.id as string;
    await seller(owner.cookie).answer(b, true).expect(409).expect((r) => expect(r.body.error.code).toBe('PAYOUT_NUMBER_STALE'));
    expect(await ready(shop.id)).toBeNull();
    expect((await rowsOf(shop.id)).map((r) => [r.id, r.status, r.holderName])).toEqual([
      [a, 'CANCELLED', null],
      [b, 'CANCELLED', null],
      [c, 'CODE_SENT', null],
    ]);
  });

  it('the code: three tries, the shared limits, never the account’s verified phone, never another flow’s code', async () => {
    const { owner } = await sellerShop('codes');
    const msisdn = freshNumber();
    const id = (await seller(owner.cookie).submit(msisdn).expect(200)).body.pending.id as string;
    // Too soon for the same number.
    await seller(owner.cookie).resend(id).expect(429).expect((r) => expect(r.body.error.code).toBe('RESEND_TOO_SOON'));

    // The shop-phone flow's own code of the same account proves nothing here, and this one nothing there.
    const other = freshNumber();
    await http().post('/v1/phone-verifications').set('Cookie', owner.cookie).send({ phone: other }).expect(201);
    const phoneCode = codeFor(other);
    if (phoneCode !== codeFor(msisdn)) await seller(owner.cookie).verify(id, phoneCode).expect(422);
    await seller(owner.cookie).verify(id, codeFor(msisdn)).expect(200);
    expect((await http().get('/v1/phone-verifications').set('Cookie', owner.cookie).expect(200)).body.verified).toBeNull();

    // Third code of the hour, then no more, and the row in progress is left alone.
    const third = (await seller(owner.cookie).submit(freshNumber()).expect(200)).body.pending.id as string;
    await seller(owner.cookie).submit(freshNumber()).expect(429).expect((r) => expect(r.body.error.code).toBe('TOO_MANY_CODES'));
    expect((await seller(owner.cookie).read().expect(200)).body.pending).toMatchObject({ id: third, step: 'CODE' });

    const code = codes.sent.at(-1)!.code;
    for (let i = 0; i < 3; i++) await seller(owner.cookie).verify(third, wrong(code)).expect(422);
    await seller(owner.cookie).verify(third, code).expect(410).expect((r) => expect(r.body.error.code).toBe('CODE_DEAD'));
  });

  it('a number no operator is known for, or not Cameroonian: 422 / 400, nothing written nor sent', async () => {
    const { owner, shop } = await sellerShop('operator');
    const sent = codes.sent.length;
    await seller(owner.cookie).submit('662000000').expect(422).expect((r) => expect(r.body.error.code).toBe('PAYOUT_NUMBER_OPERATOR_UNKNOWN'));
    await seller(owner.cookie).submit('+33612345678').expect(400).expect((r) => expect(r.body.error.code).toBe('INVALID_PHONE'));
    expect(codes.sent).toHaveLength(sent);
    expect(await rowsOf(shop.id)).toEqual([]);
  });

  it('AC6: anonymous 401; a reader 403; another shop 404 or its own page; an unapproved or suspended shop 403, but its change may be cancelled', async () => {
    const { owner, shop } = await sellerShop('roles');
    const { owner: stranger } = await sellerShop('roles-other', 'Autre Personne');
    const reader = await world.reader('roles-reader');
    const admin = await adminAccount('roles');
    const halfAdmin = await adminAccount('roles-half', false);
    const msisdn = freshNumber();
    const id = (await seller(owner.cookie).submit(msisdn).expect(200)).body.pending.id as string;
    const code = codeFor(msisdn);

    await http().get('/v1/seller/payout-number').expect(401);
    await http().post('/v1/seller/payout-number').send({ phone: msisdn }).expect(401);
    for (const call of [seller(reader.cookie).read(), seller(reader.cookie).submit(msisdn), seller(reader.cookie).verify(id, code), seller(reader.cookie).answer(id, true), seller(reader.cookie).cancel(id), seller(reader.cookie).resend(id)]) await call.expect(403);
    expect((await seller(stranger.cookie).read().expect(200)).body).toEqual({ active: null, pending: null, refused: null });
    for (const call of [seller(stranger.cookie).verify(id, code), seller(stranger.cookie).answer(id, true), seller(stranger.cookie).cancel(id), seller(stranger.cookie).resend(id)])
      await call.expect(404).expect((r) => expect(r.body.error.code).toBe('PAYOUT_NUMBER_NOT_FOUND'));
    await seller(owner.cookie).verify('not-an-id', code).expect(404);

    await desk(reader.cookie).list().expect(404);
    await desk(owner.cookie).list().expect(404);
    await desk(owner.cookie).decide(id, { confirm: true, reason: REASON }).expect(404);
    await desk(halfAdmin.cookie).list().expect(403);
    // Nothing to decide yet: the shop has not answered.
    await desk(admin.cookie).decide(id, { confirm: true, reason: REASON }).expect(409);
    await desk(admin.cookie).decide(randomUUID(), { confirm: true, reason: REASON }).expect(404);

    await seller(owner.cookie).verify(id, code).expect(200);
    await seller(owner.cookie).answer(id, true).expect(200);
    const changed = await confirmed(owner.cookie, freshNumber());
    for (const status of ['PENDING', 'SUSPENDED'] as const) {
      await prisma.store.update({ where: { id: shop.id }, data: { status, suspendedAt: status === 'SUSPENDED' ? new Date() : null } });
      await seller(owner.cookie).read().expect(403).expect((r) => expect(r.body.error.code).toBe('SHOP_NOT_APPROVED'));
      for (const call of [seller(owner.cookie).submit(freshNumber()), seller(owner.cookie).verify(changed.id, code), seller(owner.cookie).answer(changed.id, true), seller(owner.cookie).resend(changed.id)]) await call.expect(403);
    }
    await seller(owner.cookie).cancel(changed.id).expect(200);
    expect((await prisma.payoutNumber.findUniqueOrThrow({ where: { id: changed.id } })).status).toBe('CANCELLED');
  });

  it('the admin cannot confirm a number of a shop suspended since, but may refuse it', async () => {
    const { owner, shop } = await sellerShop('suspended-desk');
    const admin = await adminAccount('suspended-desk');
    const { id } = await proven(owner.cookie, freshNumber());
    await seller(owner.cookie).answer(id, false).expect(200);
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
    await desk(admin.cookie).decide(id, { confirm: true, reason: REASON }).expect(409).expect((r) => expect(r.body.error.code).toBe('SHOP_NOT_APPROVED'));
    await desk(admin.cookie).decide(id, { confirm: false, reason: REASON }).expect(200);
    expect(await ready(shop.id)).toBeNull();
  });

  it('MMGate down: « vérification du titulaire en cours », retried an hour later, never read as checked', async () => {
    const { owner, shop } = await sellerShop('down');
    const holders = app.get<HolderNames>(HOLDER_NAMES);
    const asked = vi.spyOn(holders, 'holderName');
    const msisdn = freshNumber('9');
    const { id, body } = await proven(owner.cookie, msisdn);
    expect(body.pending).toMatchObject({ step: 'HOLDER_CHECK', holderName: null });
    await seller(owner.cookie).answer(id, true).expect(409);
    const row = await prisma.payoutNumber.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ status: 'HOLDER_PENDING', holderCheckedAt: null, holderName: null });
    expect(await ready(shop.id)).toBeNull();

    const job = app.get(PayoutHolderChecks);
    asked.mockClear();
    await job.check();
    expect(asked.mock.calls.filter(([number]) => number === msisdn)).toEqual([]);
    const due = () => prisma.payoutNumber.update({ where: { id }, data: { nextHolderCheckAt: new Date(Date.now() - HOUR) } });
    await due();
    await job.check();
    expect((await prisma.payoutNumber.findUniqueOrThrow({ where: { id } })).status).toBe('HOLDER_PENDING');

    asked.mockResolvedValue({ kind: 'found', name: 'NGONO MARIE' });
    await due();
    await job.check();
    expect((await seller(owner.cookie).read().expect(200)).body.pending).toMatchObject({ step: 'CONFIRM', holderName: 'NGONO MARIE' });
  });

  it('08-06’s read waits for a write of the shop still in flight, and sees what it left', async () => {
    const { owner, shop } = await sellerShop('in-flight');
    await confirmed(owner.cookie, freshNumber());
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    let locked = () => {};
    const taken = new Promise<void>((resolve) => (locked = resolve));
    const writing = prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payout-number:${shop.id}`}))`;
      await tx.payoutNumber.updateMany({ where: { storeId: shop.id, status: 'ACTIVE' }, data: { status: 'REPLACED', replacedAt: new Date() } });
      locked();
      await held;
    });
    await taken;
    let answered = false;
    const read = payoutNumberReady(prisma, shop.id).finally(() => (answered = true));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(answered).toBe(false);
    release();
    await writing;
    expect(await read).toBeNull();
  });

  it('at the same time: two new numbers leave one; two « Oui » confirm once; two decisions record one; a cancel and a « Oui » never both win', async () => {
    const { owner, shop } = await sellerShop('races');
    const [one, two] = [freshNumber(), freshNumber()];
    const both = await Promise.all([seller(owner.cookie).submit(one), seller(owner.cookie).submit(two)]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    const rows = await rowsOf(shop.id);
    expect(rows.map((r) => r.status).sort()).toEqual(['CANCELLED', 'CODE_SENT']);

    const live = rows.find((r) => r.status === 'CODE_SENT')!;
    const code = codeFor(live.msisdn);
    const typed = await Promise.all([seller(owner.cookie).verify(live.id, code), seller(owner.cookie).verify(live.id, code)]);
    expect(typed.filter((r) => r.status === 200)).toHaveLength(1);

    const yes = await Promise.all([seller(owner.cookie).answer(live.id, true), seller(owner.cookie).answer(live.id, true)]);
    expect(yes.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await actions(shop.id)).toEqual(['PAYOUT_NUMBER_SET']);

    const { owner: second, shop: other } = await sellerShop('races-desk');
    const admin = await adminAccount('races');
    const { id } = await proven(second.cookie, freshNumber());
    await seller(second.cookie).answer(id, false).expect(200);
    const decisions = await Promise.all([desk(admin.cookie).decide(id, { confirm: true, reason: REASON }), desk(admin.cookie).decide(id, { confirm: false, reason: REASON })]);
    expect(decisions.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await journal(other.id)).filter((l) => l.action === 'PAYOUT_NUMBER_DECIDED')).toHaveLength(1);

    const { owner: third, shop: last } = await sellerShop('races-cancel');
    const at = await proven(third.cookie, freshNumber());
    const [cancel, answer] = await Promise.all([seller(third.cookie).cancel(at.id), seller(third.cookie).answer(at.id, true)]);
    const final = await prisma.payoutNumber.findUniqueOrThrow({ where: { id: at.id } });
    // Either order is honest: cancelled before the « Oui » (409), or active before the cancel (409).
    expect([cancel.status, answer.status].sort()).toEqual([200, 409]);
    expect(final.status).toBe(cancel.status === 200 ? 'CANCELLED' : 'ACTIVE');
    expect(await ready(last.id)).toEqual(cancel.status === 200 ? null : expect.objectContaining({ payoutNumberId: at.id }));
  });

  it('the database itself refuses a second active number, a payable one without its checks, and a change before 72 h', async () => {
    const { owner, shop } = await sellerShop('constraints');
    const { id } = await confirmed(owner.cookie, freshNumber());
    const base = { storeId: shop.id, operator: 'MTN' as const, msisdn: freshNumber() };
    const now = new Date();
    const whole = { ...base, codeVerifiedAt: now, holderCheckedAt: now, confirmedByShopAt: now, confirmedAt: now, activeFrom: now, change: true };
    await expect(prisma.payoutNumber.create({ data: { ...whole, status: 'ACTIVE', activeFrom: new Date(now.getTime() + 73 * HOUR) } })).rejects.toThrow(/PayoutNumber_one_active|Unique constraint/);
    await expect(prisma.payoutNumber.create({ data: { ...base, status: 'SCHEDULED' } })).rejects.toThrow(/PayoutNumber_payable_only_verified/);
    await expect(prisma.payoutNumber.create({ data: { ...whole, status: 'SCHEDULED', activeFrom: new Date(now.getTime() + 71 * HOUR) } })).rejects.toThrow(/PayoutNumber_change_protected/);
    expect((await rowsOf(shop.id)).map((r) => r.id)).toEqual([id]);
  });

  it('a deleted owner’s numbers: unnamed, masked, nobody can be paid to them', async () => {
    const { owner, shop } = await sellerShop('deleted');
    const [before, after] = [freshNumber(), freshNumber()];
    await confirmed(owner.cookie, before);
    await confirmed(owner.cookie, after);
    deleted.push(owner.id);
    await http().delete('/v1/me').set('Cookie', owner.cookie).send({ confirmation: 'SUPPRIMER', current: READER_PASS }).expect(204);
    const rows = await rowsOf(shop.id);
    expect(rows.map((r) => [r.status, r.holderName, r.msisdn])).toEqual([
      ['REPLACED', null, `*******${before.slice(-2)}`],
      ['CANCELLED', null, `*******${after.slice(-2)}`],
    ]);
    expect(await ready(shop.id)).toBeNull();
  });
});
