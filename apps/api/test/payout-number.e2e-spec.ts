import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { type MailMessage, MailSender } from '../src/common/mail/mail-sender.js';
import { mailContent } from '../src/common/mail/templates.js';
import { PhoneCodeSender, type SentCode } from '../src/common/phone-messages/phone-code-sender.js';
import { type SentMessage, WhatsAppMessageSender, type WhatsAppMessageTemplate, type WhatsAppLanguage } from '../src/common/phone-messages/whatsapp-message-sender.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { HOLDER_NAMES, type HolderNames, PayoutHolderChecks, payoutNumberReady } from '../src/payments/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld, READER_PASS } from './fixtures/cart-world.js';
import { proveSecondFactor } from './fixtures/second-factor.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'payout-e2e-';
const HOUR = 3_600_000;
const REASON = 'Appel à la boutique : le numéro est bien celui de la propriétaire.';
/** What « Recevoir le code » sends besides the number (review round 1): the account's password. */
const PROOF = { current: READER_PASS };
const DAY = 24 * HOUR;
const BLOCK_REASON = 'La boutique a appelé : ce numéro n’est pas le sien.';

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

  /** « Page 237 » with its owner « Marie Ngono » (the simulated holder is « NGONO MARIE »), the name recorded at its approval. */
  async function sellerShop(label: string, name = 'Marie Ngono') {
    const owner = await world.reader(`owner-${label}`);
    const user = await prisma.user.update({ where: { id: owner.id }, data: { role: 'SELLER', emailVerifiedAt: new Date(), name } });
    const shop = await world.shop(`Page 237 ${label}`);
    await prisma.store.update({ where: { id: shop.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id, ownerNameAtApproval: name } });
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
    submit: (phone: string, proof: object = PROOF) => http().post('/v1/seller/payout-number').set('Cookie', cookie).send({ phone, ...proof }),
    resend: (id: string) => http().post(`/v1/seller/payout-number/${id}/code`).set('Cookie', cookie).send(),
    verify: (id: string, code: string) => http().post(`/v1/seller/payout-number/${id}/verification`).set('Cookie', cookie).send({ code }),
    answer: (id: string, confirm: boolean) => http().post(`/v1/seller/payout-number/${id}/answer`).set('Cookie', cookie).send({ confirm }),
    cancel: (id: string) => http().post(`/v1/seller/payout-number/${id}/cancel`).set('Cookie', cookie).send(),
  });
  const desk = (cookie: string) => ({
    list: () => http().get('/v1/admin/payout-numbers').set('Cookie', cookie),
    payable: (...storeIds: string[]) => http().get('/v1/admin/payout-numbers/payable').query({ storeId: storeIds }).set('Cookie', cookie),
    block: (id: string, body: object = { reason: BLOCK_REASON }) => http().post(`/v1/admin/payout-numbers/${id}/block`).set('Cookie', cookie).send(body),
    decide: (id: string, body: object) => http().post(`/v1/admin/payout-numbers/${id}/decision`).set('Cookie', cookie).send(body),
  });

  const codeFor = (msisdn: string) => codes.sent.filter((c) => c.phone === e164(msisdn)).at(-1)!.code;
  const wrong = (code: string) => (code === '000000' ? '111111' : '000000');
  const ready = (storeId: string) => prisma.$transaction((tx) => payoutNumberReady(tx, storeId));
  const rowsOf = (storeId: string) => prisma.payoutNumber.findMany({ where: { storeId }, orderBy: { createdAt: 'asc' } });
  const journal = (storeId: string) => prisma.auditEntry.findMany({ where: { subjectType: 'Store', subjectId: storeId, action: { startsWith: 'PAYOUT_NUMBER' } }, orderBy: [{ createdAt: 'asc' }, { action: 'asc' }] });
  const actions = async (storeId: string) => (await journal(storeId)).map((l) => l.action).sort();
  /** Moves a confirmed number back by `ms`: the database's clock decides, so the row moves, not the clock. */
  // The database freezes both dates (review round 1, P3-1): its guard is put aside for this one write.
  const age = (id: string, ms: number) =>
    prisma.$transaction(async (tx) => {
      await tx.$executeRaw`ALTER TABLE "PayoutNumber" DISABLE TRIGGER USER`;
      await tx.$executeRaw`UPDATE "PayoutNumber" SET "confirmedAt" = "confirmedAt" - ${ms} * interval '1 millisecond', "activeFrom" = "activeFrom" - ${ms} * interval '1 millisecond' WHERE "id" = ${id}::uuid`;
      await tx.$executeRaw`ALTER TABLE "PayoutNumber" ENABLE TRIGGER USER`;
    });
  /** The advisory lock every writer of a shop's numbers takes (`lockStore`), held by another transaction. */
  const lockOf = (storeId: string) => `payout-number:${storeId}`;
  /** A promise and the function that fulfils it. */
  function signal() {
    let done = () => {};
    const promise = new Promise<void>((resolve) => (done = resolve));
    return { promise, done };
  }

  /** A transaction that holds the shop's lock until `release()`, after running `last` in it. */
  async function holdLock(storeId: string, last: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<unknown> = async () => {}) {
    const taken = signal();
    const go = signal();
    const done = prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockOf(storeId)}))`;
        taken.done();
        await go.promise;
        await last(tx);
      },
      { timeout: 15_000 },
    );
    await taken.promise;
    /** The requests queued behind this shop's lock. */
    const waiters = async () => {
      const [row] = await prisma.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS "n" FROM pg_locks
        WHERE locktype = 'advisory' AND NOT granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
          AND ((classid::bigint << 32) | objid::bigint) = hashtext(${lockOf(storeId)})::bigint`;
      return row!.n;
    };
    return {
      release: () => (go.done(), done),
      /** Sends `request` and waits until it queues behind the lock, or answers without it: `answered()` tells which. */
      async queued(request: PromiseLike<{ status: number; body: any }>) {
        const before = await waiters();
        let answered = false;
        const response = Promise.resolve(request).then((r) => {
          answered = true;
          return r;
        });
        await vi.waitFor(async () => expect(answered || (await waiters()) > before).toBe(true), { timeout: 10_000, interval: 25 });
        return { answered: () => answered, response };
      },
    };
  }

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
    expect((await seller(owner.cookie).read().expect(200)).body).toEqual({ active: null, pending: null, refused: null, blockedNumbers: [], notice: null, canEdit: true, holderCheckOpen: true });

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
    // Refused at its decision: never paid, so not « blocked » (review 3, P3-2).
    expect(refused.body.refused.blocked).toBe(false);
    expect(refused.body.blockedNumbers).toEqual([]);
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

  it('AC6: anonymous 401; a reader 403; another shop 404 or its own page; an unapproved or suspended shop reads but writes nothing, except cancelling its change', async () => {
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
    expect((await seller(stranger.cookie).read().expect(200)).body).toMatchObject({ active: null, pending: null, refused: null, notice: null });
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
      expect((await seller(owner.cookie).read().expect(200)).body).toMatchObject({ canEdit: false, pending: { id: changed.id, step: 'SCHEDULED' } });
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

  // Review round 1 (theft and money).

  it('P1-1c: a stolen session alone sets no number: the password is asked, for the first as for a change', async () => {
    const { owner, shop } = await sellerShop('password');
    const sent = codes.sent.length;
    for (const proof of [{}, { current: 'pas-le-bon' }])
      await seller(owner.cookie).submit(freshNumber(), proof).expect(400).expect((r) => expect(r.body.error.code).toBe('INVALID_CREDENTIALS'));
    expect(codes.sent).toHaveLength(sent);
    expect(await rowsOf(shop.id)).toEqual([]);

    const first = await confirmed(owner.cookie, freshNumber());
    await seller(owner.cookie).submit(freshNumber(), {}).expect(400);
    expect((await rowsOf(shop.id)).map((r) => r.id)).toEqual([first.id]);
  });

  it('P1-1c: an account without a password proves itself with a sign-in of less than 10 minutes', async () => {
    const { owner, shop } = await sellerShop('no-password');
    await prisma.user.update({ where: { id: owner.id }, data: { passwordHash: null } });
    await prisma.session.updateMany({ where: { userId: owner.id }, data: { createdAt: new Date(Date.now() - 11 * 60_000) } });
    await seller(owner.cookie).submit(freshNumber(), {}).expect(403).expect((r) => expect(r.body.error.code).toBe('REAUTH_REQUIRED'));
    expect(await rowsOf(shop.id)).toEqual([]);
    await prisma.session.updateMany({ where: { userId: owner.id }, data: { createdAt: new Date() } });
    await seller(owner.cookie).submit(freshNumber(), {}).expect(200);
  });

  it('P1-1b: the account renamed to the thief’s own SIM holder: the number goes to the admin, who sees both names', async () => {
    const { owner, shop } = await sellerShop('renamed');
    const admin = await adminAccount('renamed');
    await http().patch('/v1/me').set('Cookie', owner.cookie).send({ name: 'Paul Mbarga' }).expect(200);
    // The simulated holder of a number ending in 2 is « MBARGA PAUL ».
    const { id } = await proven(owner.cookie, freshNumber('2'));
    expect((await seller(owner.cookie).answer(id, true).expect(200)).body.pending).toMatchObject({ step: 'REVIEW' });
    expect(await ready(shop.id)).toBeNull();
    const listed = (await desk(admin.cookie).list().expect(200)).body.items.find((i: { id: string }) => i.id === id);
    expect(listed).toMatchObject({ ownerName: 'Paul Mbarga', approvedName: 'Marie Ngono', nameChanged: true, holderName: 'MBARGA PAUL', reason: 'NAME_CHANGED' });
    // The admin's « oui » pays this number; the recorded name stays.
    await desk(admin.cookie).decide(id, { confirm: true, reason: REASON }).expect(200);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: shop.id } })).ownerNameAtApproval).toBe('Marie Ngono');
  });

  it('P1-1b: a name changed since the approval is not trusted even when the holder still matches the recorded one; none recorded, neither', async () => {
    const { owner } = await sellerShop('since');
    await http().patch('/v1/me').set('Cookie', owner.cookie).send({ name: 'Marie Ngono Fils' }).expect(200);
    const { id } = await proven(owner.cookie, freshNumber());
    expect((await seller(owner.cookie).answer(id, true).expect(200)).body.pending.step).toBe('REVIEW');

    const { owner: other, shop } = await sellerShop('unrecorded');
    await prisma.store.update({ where: { id: shop.id }, data: { ownerNameAtApproval: null } });
    const asked = await proven(other.cookie, freshNumber());
    expect((await seller(other.cookie).answer(asked.id, true).expect(200)).body.pending.step).toBe('REVIEW');
    expect(await ready(shop.id)).toBeNull();
    expect((await rowsOf(shop.id))[0]).toMatchObject({ reviewReason: 'NAME_MISMATCH' });
  });

  it('P1-1a: a number once sent to the admin goes back to them: « Non », a new submit, another spelling, a cancel', async () => {
    const { owner, shop } = await sellerShop('flagged');
    const msisdn = freshNumber();
    const one = await proven(owner.cookie, msisdn);
    await seller(owner.cookie).answer(one.id, false).expect(200);
    const rest = () => prisma.phoneVerification.updateMany({ where: { userId: owner.id }, data: { createdAt: new Date(Date.now() - 70 * 60_000) } });

    // Submitted again while it waits for the admin: the waiting row is cancelled, the new one is not paid.
    await rest();
    const spelled = `+237 ${msisdn.slice(0, 3)} ${msisdn.slice(3, 6)} ${msisdn.slice(6)}`;
    const asked = await seller(owner.cookie).submit(spelled).expect(200);
    const two = { id: asked.body.pending.id as string };
    await seller(owner.cookie).verify(two.id, codeFor(msisdn)).expect(200);
    expect((await seller(owner.cookie).answer(two.id, true).expect(200)).body.pending.step).toBe('REVIEW');
    expect(await ready(shop.id)).toBeNull();

    await rest();
    await seller(owner.cookie).cancel(two.id).expect(200);
    const three = await proven(owner.cookie, msisdn);
    expect((await seller(owner.cookie).answer(three.id, true).expect(200)).body.pending.step).toBe('REVIEW');
    expect(await ready(shop.id)).toBeNull();
    expect((await rowsOf(shop.id)).map((r) => [r.status, r.reviewReason])).toEqual([
      ['CANCELLED', 'SHOP_REJECTED'],
      ['CANCELLED', 'FLAGGED_BEFORE'],
      ['NEEDS_OWNER', 'FLAGGED_BEFORE'],
    ]);
  });

  it('P2-1: a suspended shop sees the change that waits, so it can cancel it', async () => {
    const { owner, shop } = await sellerShop('suspended-read');
    await confirmed(owner.cookie, freshNumber());
    const changed = await confirmed(owner.cookie, freshNumber());
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
    expect((await seller(owner.cookie).read().expect(200)).body).toMatchObject({ canEdit: false, pending: { id: changed.id, step: 'SCHEDULED' } });
  });

  it('P2-2: the account deleted while a writer of the shop’s numbers is at work: it waits for the lock first, nothing deadlocks', async () => {
    const { owner, shop } = await sellerShop('deletion-lock');
    await confirmed(owner.cookie, freshNumber());
    const taken = signal();
    const go = signal();
    const writer = prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockOf(shop.id)}))`;
        taken.done();
        await go.promise;
        // What a writer takes after the lock: the shop's row, and a row that names the account.
        await tx.$executeRaw`SELECT 1 FROM "Store" WHERE "id" = ${shop.id}::uuid FOR NO KEY UPDATE`;
        await tx.$executeRaw`SELECT 1 FROM "User" WHERE "id" = ${owner.id}::uuid FOR KEY SHARE`;
      },
      { timeout: 15_000 },
    );
    await taken.promise;
    const deletion = http()
      .delete('/v1/me')
      .set('Cookie', owner.cookie)
      .send({ confirmation: 'SUPPRIMER', current: READER_PASS })
      .then((r) => r.status);
    await vi.waitFor(async () => {
      const [waiting] = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM pg_locks WHERE "locktype" = 'advisory' AND NOT "granted" AND "database" = (SELECT oid FROM pg_database WHERE datname = current_database())`;
      expect(waiting!.n).toBeGreaterThan(0);
    });
    go.done();
    const [written, status] = await Promise.allSettled([writer, deletion]);
    expect([written.status, status.status === 'fulfilled' && status.value]).toEqual(['fulfilled', 204]);
    deleted.push(owner.id);
    expect((await prisma.store.findUniqueOrThrow({ where: { id: shop.id } })).ownerNameAtApproval).toBeNull();
    expect((await rowsOf(shop.id))[0]).toMatchObject({ status: 'REPLACED', msisdn: expect.stringMatching(/^\*{7}\d\d$/) });
  });

  it('P2-3: a confirmed number is said on the seller’s pages for 7 days, whatever became of the email', async () => {
    const { owner } = await sellerShop('notice');
    const first = await confirmed(owner.cookie, freshNumber());
    expect(first.body.notice).toMatchObject({ change: false, phoneMasked: first.body.active.phoneMasked });
    await age(first.id, 7 * DAY - 60_000);
    expect((await seller(owner.cookie).read().expect(200)).body.notice).not.toBeNull();
    await age(first.id, 120_000);
    expect((await seller(owner.cookie).read().expect(200)).body.notice).toBeNull();

    const changed = await confirmed(owner.cookie, freshNumber());
    expect(changed.body.notice).toMatchObject({ change: true, phoneMasked: changed.body.pending.phoneMasked, activeFrom: changed.body.pending.activeFrom });
    await seller(owner.cookie).cancel(changed.id).expect(200);
    expect((await seller(owner.cookie).read().expect(200)).body.notice).toBeNull();
  });

  it('P2-4: while no operator can be asked, the answer says so', async () => {
    const { owner } = await sellerShop('closed');
    const holders = app.get<HolderNames & { available: boolean }>(HOLDER_NAMES);
    const before = holders.available;
    holders.available = false;
    try {
      expect((await seller(owner.cookie).read().expect(200)).body.holderCheckOpen).toBe(false);
    } finally {
      holders.available = before;
    }
  });

  it('P3-1: plain SQL cannot move an approved number, its shop or its dates; masking stays allowed', async () => {
    const { owner } = await sellerShop('frozen');
    const other = await world.shop('Page 237 frozen-other');
    const { id } = await confirmed(owner.cookie, freshNumber());
    const writes = [
      () => prisma.$executeRaw`UPDATE "PayoutNumber" SET "msisdn" = '677000111' WHERE "id" = ${id}::uuid`,
      () => prisma.$executeRaw`UPDATE "PayoutNumber" SET "operator" = 'ORANGE' WHERE "id" = ${id}::uuid`,
      () => prisma.$executeRaw`UPDATE "PayoutNumber" SET "storeId" = ${other.id}::uuid WHERE "id" = ${id}::uuid`,
      () => prisma.$executeRaw`UPDATE "PayoutNumber" SET "confirmedAt" = "confirmedAt" - interval '80 hours' WHERE "id" = ${id}::uuid`,
      () => prisma.$executeRaw`UPDATE "PayoutNumber" SET "activeFrom" = "activeFrom" - interval '80 hours' WHERE "id" = ${id}::uuid`,
      () => prisma.$executeRaw`UPDATE "PayoutNumber" SET "activeFrom" = NULL WHERE "id" = ${id}::uuid`,
    ];
    for (const write of writes) await expect(write()).rejects.toThrow('PayoutNumber_frozen');
    expect(await prisma.$executeRaw`UPDATE "PayoutNumber" SET "msisdn" = '*******' || right("msisdn", 2) WHERE "id" = ${id}::uuid`).toBe(1);
  });

  it('P3-2: the payable number is refused to a transaction that reads an older snapshot', async () => {
    const { owner, shop } = await sellerShop('isolation');
    await confirmed(owner.cookie, freshNumber());
    for (const isolationLevel of ['RepeatableRead', 'Serializable'] as const)
      await expect(prisma.$transaction((tx) => payoutNumberReady(tx, shop.id), { isolationLevel })).rejects.toThrow('READ COMMITTED');
    expect(await ready(shop.id)).not.toBeNull();
  });

  it('P3-3: the seller’s cancel waits for the shop’s lock', async () => {
    const { owner, shop } = await sellerShop('cancel-lock');
    const id = (await seller(owner.cookie).submit(freshNumber()).expect(200)).body.pending.id as string;
    const taken = signal();
    const release = signal();
    const holding = prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockOf(shop.id)}))`;
        taken.done();
        await release.promise;
      },
      { timeout: 15_000 },
    );
    await taken.promise;
    let answered = false;
    const cancel = seller(owner.cookie)
      .cancel(id)
      .then((r) => {
        answered = true;
        return r.status;
      });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(answered).toBe(false);
    release.done();
    await holding;
    expect(await cancel).toBe(200);
  });

  it('P3-4: a run of the job stops asking before its lock ends', async () => {
    const { owner } = await sellerShop('budget');
    const { id: first } = await proven(owner.cookie, freshNumber('9'));
    const rows = [first];
    for (const label of ['budget-2', 'budget-3']) rows.push((await proven((await sellerShop(label)).owner.cookie, freshNumber('9'))).id);
    await prisma.payoutNumber.updateMany({ where: { id: { in: rows } }, data: { nextHolderCheckAt: new Date('2000-01-01') } });
    const now = Date.now.bind(Date);
    let passed = 0;
    vi.spyOn(Date, 'now').mockImplementation(() => now() + passed);
    const asked = vi.spyOn(app.get<HolderNames>(HOLDER_NAMES), 'holderName').mockImplementation(async () => {
      passed += 3 * 60_000;
      return { kind: 'unavailable' };
    });
    await app.get(PayoutHolderChecks).check();
    expect(asked).toHaveBeenCalledTimes(2);
  });

  it('P3-5: an operator slower than 10 s is not waited for: the answer says it is being checked, the name lands later', async () => {
    const { owner } = await sellerShop('slow');
    const holders = app.get<HolderNames>(HOLDER_NAMES);
    vi.spyOn(holders, 'holderName').mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve({ kind: 'found', name: 'NGONO MARIE' }), 12_000)));
    const msisdn = freshNumber();
    const { id, body } = await proven(owner.cookie, msisdn);
    expect(body.pending).toMatchObject({ id, step: 'HOLDER_CHECK' });
    await vi.waitFor(async () => expect((await prisma.payoutNumber.findUniqueOrThrow({ where: { id } })).status).toBe('AWAITING_SHOP'), { timeout: 8_000, interval: 500 });
  }, 40_000);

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
    const read = ready(shop.id).finally(() => (answered = true));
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

  // Review round 2.

  it('R2 P2-1: the admin blocks a change then the number paid: nobody is paid, journaled once, the shop told, and only a new code and the admin bring it back', async () => {
    const { owner, shop } = await sellerShop('block');
    const admin = await adminAccount('block');
    const [before, after] = [freshNumber(), freshNumber()];
    const first = await confirmed(owner.cookie, before);
    const changed = await confirmed(owner.cookie, after);
    expect((await desk(admin.cookie).payable(shop.id).expect(200)).body.items).toEqual([
      expect.objectContaining({ id: first.id, storeId: shop.id, status: 'ACTIVE', operator: 'MTN', phoneMasked: masked(before), holderName: 'NGONO MARIE' }),
      expect.objectContaining({ id: changed.id, status: 'SCHEDULED', phoneMasked: masked(after) }),
    ]);

    mail.sent.length = 0;
    await desk(admin.cookie).block(changed.id, { reason: 'court' }).expect(400);
    expect((await desk(admin.cookie).block(changed.id).expect(200)).body).toEqual({ id: changed.id, status: 'REFUSED' });
    // Asked again: the same answer, no second line, no second email.
    expect((await desk(admin.cookie).block(changed.id).expect(200)).body).toEqual({ id: changed.id, status: 'REFUSED' });
    await age(changed.id, 73 * HOUR);
    expect(await ready(shop.id)).toMatchObject({ payoutNumberId: first.id });
    expect((await actions(shop.id)).filter((a) => a === 'PAYOUT_NUMBER_BLOCKED')).toHaveLength(1);
    await vi.waitFor(() => expect(mail.sent.filter((m) => m.to === owner.email)).toHaveLength(1));
    expect(mail.sent[0]!.text).not.toContain(after);

    await desk(admin.cookie).block(first.id).expect(200);
    expect(await ready(shop.id)).toBeNull();
    const rows = await rowsOf(shop.id);
    expect(rows.map((r) => [r.status, r.holderName, r.decisionReason])).toEqual([
      ['REFUSED', null, BLOCK_REASON],
      ['REFUSED', null, BLOCK_REASON],
    ]);
    const line = (await journal(shop.id)).find((l) => l.action === 'PAYOUT_NUMBER_BLOCKED')!;
    expect(line).toMatchObject({ reason: BLOCK_REASON });
    expect(JSON.stringify(line)).not.toContain(after);
    expect((await desk(admin.cookie).payable(shop.id).expect(200)).body.items).toEqual([]);
    const seen = (await seller(owner.cookie).read().expect(200)).body;
    expect(seen).toMatchObject({ active: null, pending: null, refused: { blocked: true, reason: BLOCK_REASON }, notice: { blockedAt: expect.any(String) } });
    await vi.waitFor(() => expect(mail.sent.filter((m) => m.to === owner.email)).toHaveLength(2));

    // The blocked number again: the password, a new code, and the admin, whatever the names say.
    await prisma.phoneVerification.updateMany({ where: { userId: owner.id }, data: { createdAt: new Date(Date.now() - 2 * 60_000) } });
    await seller(owner.cookie).submit(before, {}).expect(400);
    const again = await proven(owner.cookie, before);
    expect((await seller(owner.cookie).answer(again.id, true).expect(200)).body.pending).toMatchObject({ step: 'REVIEW' });
    expect(await ready(shop.id)).toBeNull();
    const listed = (await desk(admin.cookie).list().expect(200)).body.items.find((i: { id: string }) => i.id === again.id);
    // It takes over from an earlier number, blocked or not: 72 h, and no old number to name.
    expect(listed).toMatchObject({ reason: 'REFUSED_BEFORE', change: true, currentPhoneMasked: null });
    expect((await desk(admin.cookie).decide(again.id, { confirm: true, reason: REASON }).expect(200)).body.status).toBe('SCHEDULED');
    expect(await ready(shop.id)).toBeNull();
  });

  it('R2 P2-1: a block is the admin’s alone, and only of a number that is paid or about to be', async () => {
    const { owner, shop } = await sellerShop('block-roles');
    const reader = await world.reader('block-reader');
    const admin = await adminAccount('block-roles');
    const halfAdmin = await adminAccount('block-half', false);
    const first = await confirmed(owner.cookie, freshNumber());

    // The guichet is a 404 to anyone but an admin, signed out included (story 10-07).
    await http().get(`/v1/admin/payout-numbers/payable?storeId=${shop.id}`).expect(404);
    await http().post(`/v1/admin/payout-numbers/${first.id}/block`).send({ reason: BLOCK_REASON }).expect(404);
    for (const cookie of [reader.cookie, owner.cookie]) {
      await desk(cookie).payable(shop.id).expect(404);
      await desk(cookie).block(first.id).expect(404);
    }
    await desk(halfAdmin.cookie).payable(shop.id).expect(403);
    await desk(halfAdmin.cookie).block(first.id).expect(403);
    await desk(admin.cookie).payable('not-an-id').expect(400);
    await desk(admin.cookie).block(randomUUID()).expect(404);
    await desk(admin.cookie).block('not-an-id').expect(404);
    expect(await ready(shop.id)).toMatchObject({ payoutNumberId: first.id });
    expect(await actions(shop.id)).toEqual(['PAYOUT_NUMBER_SET']);

    const next = (await seller(owner.cookie).submit(freshNumber()).expect(200)).body.pending.id as string;
    await desk(admin.cookie).block(next).expect(409).expect((r) => expect(r.body.error.code).toBe('PAYOUT_NUMBER_STALE'));
  });

  it('R2 P2-1: a block runs under the shop’s lock: against the seller’s cancel, one of the two wins', async () => {
    const { owner, shop } = await sellerShop('block-lock');
    const admin = await adminAccount('block-lock');
    await confirmed(owner.cookie, freshNumber());
    const changed = await confirmed(owner.cookie, freshNumber());

    const held = await holdLock(shop.id);
    const block = await held.queued(desk(admin.cookie).block(changed.id));
    expect(block.answered()).toBe(false);
    const cancel = await held.queued(seller(owner.cookie).cancel(changed.id));
    await held.release();
    const statuses = [(await block.response).status, (await cancel.response).status];
    expect([...statuses].sort()).toEqual([200, 409]);
    const row = await prisma.payoutNumber.findUniqueOrThrow({ where: { id: changed.id } });
    expect(row.status).toBe(statuses[0] === 200 ? 'REFUSED' : 'CANCELLED');
    expect((await actions(shop.id)).filter((a) => a === 'PAYOUT_NUMBER_BLOCKED' || a === 'PAYOUT_NUMBER_CANCELLED')).toHaveLength(1);
  });

  it('R2 P2-1: a shop that is not approved has no payable number', async () => {
    const { owner, shop } = await sellerShop('not-approved');
    const { id } = await confirmed(owner.cookie, freshNumber());
    for (const status of ['PENDING', 'SUSPENDED'] as const) {
      await prisma.store.update({ where: { id: shop.id }, data: { status, suspendedAt: status === 'SUSPENDED' ? new Date() : null } });
      expect(await ready(shop.id)).toBeNull();
    }
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'APPROVED', suspendedAt: null } });
    expect(await ready(shop.id)).toMatchObject({ payoutNumberId: id });
  });

  it('R2 P2-2: the cancel has its own limit: the other writes cannot use it up, an unknown or stale id neither', async () => {
    const { owner, shop } = await sellerShop('cancel-limit');
    const saved = { writes: process.env.PAYOUT_NUMBER_ACCOUNT_LIMIT, cancels: process.env.PAYOUT_CANCEL_ACCOUNT_LIMIT };
    process.env.PAYOUT_CANCEL_ACCOUNT_LIMIT = '2';
    try {
      const submit = async () => (await seller(owner.cookie).submit(freshNumber()).expect(200)).body.pending.id as string;
      const one = await submit();
      await seller(owner.cookie).cancel(one).expect(200);
      const two = await submit();
      // The other writes' budget used up.
      process.env.PAYOUT_NUMBER_ACCOUNT_LIMIT = '1';
      await seller(owner.cookie).resend(two).expect(429).expect((r) => expect(r.body.error).toMatchObject({ code: 'RATE_LIMITED', details: { limit: 'perUserPayoutNumber' } }));
      // Neither an unknown id nor one with nothing left to cancel counts.
      for (let i = 0; i < 3; i++) await seller(owner.cookie).cancel(randomUUID()).expect(404);
      for (let i = 0; i < 3; i++) await seller(owner.cookie).cancel(one).expect(409);
      await seller(owner.cookie).cancel(two).expect(200);
      const three = await prisma.payoutNumber.create({ data: { storeId: shop.id, operator: 'MTN', msisdn: freshNumber() } });
      await seller(owner.cookie).cancel(three.id).expect(429).expect((r) => expect(r.body.error).toMatchObject({ code: 'RATE_LIMITED', details: { limit: 'perUserPayoutCancel' } }));
      expect((await prisma.payoutNumber.findUniqueOrThrow({ where: { id: three.id } })).status).toBe('CODE_SENT');
    } finally {
      process.env.PAYOUT_NUMBER_ACCOUNT_LIMIT = saved.writes;
      if (saved.cancels === undefined) delete process.env.PAYOUT_CANCEL_ACCOUNT_LIMIT;
      else process.env.PAYOUT_CANCEL_ACCOUNT_LIMIT = saved.cancels;
    }
  });

  it('R2 P3-1: an account deleted while a number is submitted leaves no row', async () => {
    const { owner, shop } = await sellerShop('submit-deleted');
    // What a deletion leaves once committed: the submit, waiting for the lock, must see it.
    const held = await holdLock(shop.id, (tx) => tx.user.update({ where: { id: owner.id }, data: { deletedAt: new Date() } }));
    const submit = await held.queued(seller(owner.cookie).submit(freshNumber()));
    await held.release();
    expect((await submit.response).status).toBe(401);
    expect(await rowsOf(shop.id)).toEqual([]);
    await prisma.user.update({ where: { id: owner.id }, data: { deletedAt: null } });
  });

  it('R2 P3-2: a new number waits for the shop’s lock', async () => {
    const { owner, shop } = await sellerShop('submit-lock');
    const held = await holdLock(shop.id);
    const submit = await held.queued(seller(owner.cookie).submit(freshNumber()));
    expect(submit.answered()).toBe(false);
    expect(await rowsOf(shop.id)).toEqual([]);
    await held.release();
    expect((await submit.response).status).toBe(200);
  });

  it('R2 P3-2: the code step takes the shop’s lock before it touches the code’s row', async () => {
    const { owner, shop } = await sellerShop('verify-lock');
    const msisdn = freshNumber();
    const id = (await seller(owner.cookie).submit(msisdn).expect(200)).body.pending.id as string;
    // NOWAIT: it fails if the waiting code step already holds the code's row.
    const held = await holdLock(shop.id, (tx) => tx.$queryRaw`SELECT "id" FROM "PhoneVerification" WHERE "context" = ${`payout:${id}`} FOR UPDATE NOWAIT`);
    const verify = await held.queued(seller(owner.cookie).verify(id, codeFor(msisdn)));
    expect(verify.answered()).toBe(false);
    await held.release();
    expect((await verify.response).status).toBe(200);
  });

  it('R2 P3-2: a change confirmed while a number is being submitted is seen under the lock', async () => {
    const { owner, shop } = await sellerShop('submit-allowed');
    await confirmed(owner.cookie, freshNumber());
    const waiting = await proven(owner.cookie, freshNumber());
    // What a concurrent « Oui » commits.
    const now = new Date();
    const held = await holdLock(shop.id, (tx) =>
      tx.payoutNumber.update({ where: { id: waiting.id }, data: { status: 'SCHEDULED', change: true, confirmedByShopAt: now, confirmedAt: now, activeFrom: new Date(now.getTime() + 73 * HOUR) } }),
    );
    const submit = await held.queued(seller(owner.cookie).submit(freshNumber()));
    await held.release();
    const res = await submit.response;
    expect([res.status, res.body.error?.code]).toEqual([409, 'PAYOUT_NUMBER_CHANGE_PENDING']);
  });

  it('R2 P3-2: a shop suspended while its code is being checked proves nothing, and the code is not spent', async () => {
    const { owner, shop } = await sellerShop('verify-suspended');
    const msisdn = freshNumber();
    const id = (await seller(owner.cookie).submit(msisdn).expect(200)).body.pending.id as string;
    const held = await holdLock(shop.id, (tx) => tx.store.update({ where: { id: shop.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } }));
    const verify = await held.queued(seller(owner.cookie).verify(id, codeFor(msisdn)));
    await held.release();
    expect((await verify.response).status).toBe(403);
    expect((await prisma.payoutNumber.findUniqueOrThrow({ where: { id } })).status).toBe('CODE_SENT');
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'APPROVED', suspendedAt: null } });
    await seller(owner.cookie).verify(id, codeFor(msisdn)).expect(200);
  });

  it('R2 P3-2: the hourly job asks nothing for a shop that is not approved', async () => {
    const { owner, shop } = await sellerShop('job-suspended');
    const msisdn = freshNumber('9');
    const { id } = await proven(owner.cookie, msisdn);
    await prisma.payoutNumber.update({ where: { id }, data: { nextHolderCheckAt: new Date('2000-01-01') } });
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
    const asked = vi.spyOn(app.get<HolderNames>(HOLDER_NAMES), 'holderName');
    await app.get(PayoutHolderChecks).check();
    expect(asked.mock.calls.filter(([number]) => number === msisdn)).toEqual([]);
  });

  it('R2 P3-3: with no name recorded at approval, the admin is told that, not that the names differ', async () => {
    const { owner, shop } = await sellerShop('no-record');
    const admin = await adminAccount('no-record');
    await prisma.store.update({ where: { id: shop.id }, data: { ownerNameAtApproval: null } });
    const { id } = await proven(owner.cookie, freshNumber());
    await seller(owner.cookie).answer(id, true).expect(200);
    const listed = (await desk(admin.cookie).list().expect(200)).body.items.find((i: { id: string }) => i.id === id);
    expect(listed).toMatchObject({ approvedName: null, reason: 'NAME_UNRECORDED' });
  });

  it('R2 P3-5: a holder’s name left unanswered 7 days is void at « Oui »; just under, it counts', async () => {
    const { owner, shop } = await sellerShop('expired');
    const { id } = await proven(owner.cookie, freshNumber());
    const readAt = (ago: number) => prisma.payoutNumber.update({ where: { id }, data: { holderCheckedAt: new Date(Date.now() - ago) } });
    await readAt(7 * DAY + 60_000);
    await seller(owner.cookie).answer(id, true).expect(409).expect((r) => expect(r.body.error.code).toBe('PAYOUT_NUMBER_EXPIRED'));
    expect((await rowsOf(shop.id))[0]).toMatchObject({ status: 'CANCELLED', holderName: null, cancelledAt: expect.any(Date) });
    expect(await ready(shop.id)).toBeNull();

    const again = await proven(owner.cookie, freshNumber());
    await prisma.payoutNumber.update({ where: { id: again.id }, data: { holderCheckedAt: new Date(Date.now() - 7 * DAY + 60_000) } });
    await seller(owner.cookie).answer(again.id, true).expect(200);
    expect(await ready(shop.id)).toMatchObject({ payoutNumberId: again.id });
  });

  // Review round 3.

  it('R3 P2-1: the shop reads why each number was blocked: while a change waits, both, suspended, and after another is confirmed', async () => {
    const { owner, shop } = await sellerShop('reasons');
    const admin = await adminAccount('reasons');
    // Different last digits, so the two masked numbers differ (a « 2 » ending names another holder).
    const [one, two] = [freshNumber('1'), freshNumber('3')];
    const [firstWhy, secondWhy] = ['Raison du premier blocage', 'Raison du second blocage'];
    const first = await confirmed(owner.cookie, one);
    const second = await confirmed(owner.cookie, two);
    const read = async () => (await seller(owner.cookie).read().expect(200)).body;
    const blocked = (msisdn: string, reason: string) => ({ phoneMasked: masked(msisdn), reason, decidedAt: expect.any(String) });
    await desk(admin.cookie).block(first.id, { reason: firstWhy }).expect(200);
    expect(await read()).toMatchObject({ pending: { id: second.id, step: 'SCHEDULED' }, blockedNumbers: [blocked(one, firstWhy)] });
    await desk(admin.cookie).block(second.id, { reason: secondWhy }).expect(200);
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
    expect((await read()).blockedNumbers).toEqual([blocked(two, secondWhy), blocked(one, firstWhy)]);

    // Another number confirmed since hides nothing (review 4): both blocks are still read.
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'APPROVED', suspendedAt: null } });
    const third = await confirmed(owner.cookie, freshNumber('4'));
    expect((await read()).blockedNumbers).toEqual([blocked(two, secondWhy), blocked(one, firstWhy)]);
    await seller(owner.cookie).cancel(third.id).expect(200);
    expect((await read()).blockedNumbers).toHaveLength(2);
  });

  it('R3 P2-2: a suspension waits for the transaction that read the payable number', async () => {
    const { owner, shop } = await sellerShop('share-lock');
    await confirmed(owner.cookie, freshNumber());
    const got = signal();
    const go = signal();
    const paying = prisma.$transaction(
      async (tx) => {
        const read = await payoutNumberReady(tx, shop.id);
        got.done();
        await go.promise;
        return read;
      },
      { timeout: 15_000 },
    );
    await got.promise;
    let done = false;
    const suspension = prisma.store.update({ where: { id: shop.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } }).then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(done).toBe(false);
    go.done();
    expect(await paying).not.toBeNull();
    await suspension;
    expect(await ready(shop.id)).toBeNull();
  });

  it('R3 P2-2: two payable rows (active and due), a suspension in flight: the read answers null', async () => {
    const { owner, shop } = await sellerShop('share-due');
    await confirmed(owner.cookie, freshNumber());
    const changed = await confirmed(owner.cookie, freshNumber());
    await age(changed.id, 73 * HOUR);
    const got = signal();
    const go = signal();
    const suspension = prisma.$transaction(
      async (tx) => {
        await tx.store.update({ where: { id: shop.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
        got.done();
        await go.promise;
      },
      { timeout: 15_000 },
    );
    await got.promise;
    const read = ready(shop.id);
    await new Promise((resolve) => setTimeout(resolve, 400));
    go.done();
    await suspension;
    expect(await read).toBeNull();
  });

  it('R3 P3-1: a change whose 72 h passed, blocked: it is the number paid that is refused, the one it replaced is never paid again', async () => {
    const { owner, shop } = await sellerShop('block-due');
    const admin = await adminAccount('block-due');
    const first = await confirmed(owner.cookie, freshNumber());
    const changed = await confirmed(owner.cookie, freshNumber());
    await age(changed.id, 73 * HOUR);
    await desk(admin.cookie).block(changed.id).expect(200);
    expect(await ready(shop.id)).toBeNull();
    expect((await rowsOf(shop.id)).map((r) => [r.id, r.status])).toEqual([
      [first.id, 'REPLACED'],
      [changed.id, 'REFUSED'],
    ]);
  });

  it('R3 P3-4: the reason of a block is read even behind 20 later attempts; a number typed since hides the last refusal', async () => {
    const { owner, shop } = await sellerShop('old-block');
    const admin = await adminAccount('old-block');
    const { id } = await confirmed(owner.cookie, freshNumber());
    await prisma.payoutNumber.createMany({ data: Array.from({ length: 20 }, () => ({ storeId: shop.id, operator: 'MTN' as const, msisdn: freshNumber(), status: 'CANCELLED' as const, cancelledAt: new Date() })) });
    await desk(admin.cookie).block(id).expect(200);
    expect((await seller(owner.cookie).read().expect(200)).body.refused).toMatchObject({ reason: BLOCK_REASON, blocked: true });
    expect((await seller(owner.cookie).submit(freshNumber()).expect(200)).body.refused).toBeNull();
  });

  it('R3 P3-5: the payable number is refused outside a transaction', async () => {
    const { owner, shop } = await sellerShop('outside');
    await confirmed(owner.cookie, freshNumber());
    // The type refuses the bare client…
    // @ts-expect-error a transaction client only
    await expect(payoutNumberReady(prisma, shop.id)).rejects.toThrow('inside a transaction');
    // …and the run time does where a caller's own type had widened it.
    const widened: Prisma.TransactionClient = prisma;
    await expect(payoutNumberReady(widened, shop.id)).rejects.toThrow('inside a transaction');
  });

  it('R3 P3-3, P3-7: the emails keep the masked number on one line; a blocked one says it is for this shop', async () => {
    const { owner } = await sellerShop('mail');
    const admin = await adminAccount('mail');
    const [one, two] = [freshNumber('1'), freshNumber('3')];
    mail.sent.length = 0;
    await confirmed(owner.cookie, one);
    const changed = await confirmed(owner.cookie, two);
    await desk(admin.cookie).block(changed.id).expect(200);
    await vi.waitFor(() => expect(mail.sent.filter((m) => m.to === owner.email)).toHaveLength(3));
    const sent = mail.sent.filter((m) => m.to === owner.email);
    for (const [message, msisdn] of [[sent[0]!, one], [sent[1]!, two], [sent[2]!, two]] as const) {
      const unbroken = masked(msisdn).replaceAll(' ', '\u00a0');
      expect(message.text).toContain(unbroken);
      expect(message.html).toContain(unbroken);
      expect(message.text).not.toContain(masked(msisdn));
    }
    expect(sent[2]!.text).toContain('pour cette boutique');
    expect(mailContent('en', { key: 'payoutNumberBlocked', params: { shop: 'Page 237', number: masked(two) }, link: 'https://x.test' }).line).toContain('for this shop');
  });

  it('R3 P3-9: ids with nothing to drop have a ceiling of their own, which never stops a real cancel', async () => {
    const { owner, shop } = await sellerShop('cancel-misses');
    process.env.PAYOUT_CANCEL_MISS_ACCOUNT_LIMIT = '3';
    try {
      const submit = async () => (await seller(owner.cookie).submit(freshNumber()).expect(200)).body.pending.id as string;
      const stale = await submit();
      await seller(owner.cookie).cancel(stale).expect(200);
      await seller(owner.cookie).cancel(randomUUID()).expect(404);
      await seller(owner.cookie).cancel(randomUUID()).expect(404);
      await seller(owner.cookie).cancel(stale).expect(409);
      const tooMany = (r: { body: { error: object } }) => expect(r.body.error).toMatchObject({ code: 'RATE_LIMITED', details: { limit: 'perUserPayoutCancelMiss' } });
      await seller(owner.cookie).cancel(randomUUID()).expect(429).expect(tooMany);
      // Its own row, with nothing left to drop, keeps its true answer (review 4).
      await seller(owner.cookie).cancel(stale).expect(409).expect((r) => expect(r.body.error.code).toBe('PAYOUT_NUMBER_STALE'));
      // Refused before the shop's lock is taken: answered while another writer holds it.
      const held = await holdLock(shop.id);
      const refused = await held.queued(seller(owner.cookie).cancel(randomUUID()));
      expect(refused.answered()).toBe(true);
      await held.release();
      // A number to drop is still dropped.
      const real = await submit();
      await seller(owner.cookie).cancel(real).expect(200);
      expect((await prisma.payoutNumber.findUniqueOrThrow({ where: { id: real } })).status).toBe('CANCELLED');
    } finally {
      delete process.env.PAYOUT_CANCEL_MISS_ACCOUNT_LIMIT;
    }
  });

  // Review round 4.

  /** The codes already asked by this account count no more toward its limits. */
  const codesAgain = (userId: string) => prisma.phoneVerification.updateMany({ where: { userId }, data: { createdAt: new Date(Date.now() - 2 * HOUR) } });
  /** Moves a blocked number back by `ms`, its confirmation and then its block, which is never before it. */
  const ageBlock = async (id: string, ms: number) => {
    await age(id, ms);
    const { decidedAt } = await prisma.payoutNumber.findUniqueOrThrow({ where: { id } });
    await prisma.payoutNumber.update({ where: { id }, data: { decidedAt: new Date(decidedAt!.getTime() - ms) } });
  };
  const reasonsRead = async (cookie: string): Promise<string[]> => (await seller(cookie).read().expect(200)).body.blockedNumbers.map((b: { reason: string }) => b.reason);
  const [WHY_ONE, WHY_TWO] = ['Raison du premier blocage', 'Raison du second blocage'];

  it('R4 P2-1: the number paid blocked, then the one at the desk confirmed: the reason is read during its 72 h and after', async () => {
    const { owner } = await sellerShop('desk-after-block');
    const admin = await adminAccount('desk-after-block');
    const first = await confirmed(owner.cookie, freshNumber('1'));
    const { id } = await proven(owner.cookie, freshNumber('3'));
    expect((await seller(owner.cookie).answer(id, false).expect(200)).body.pending.step).toBe('REVIEW');
    await desk(admin.cookie).block(first.id, { reason: WHY_ONE }).expect(200);
    expect((await desk(admin.cookie).decide(id, { confirm: true, reason: REASON }).expect(200)).body.status).toBe('SCHEDULED');
    expect(await reasonsRead(owner.cookie)).toEqual([WHY_ONE]);
    await age(id, 73 * HOUR);
    expect((await seller(owner.cookie).read().expect(200)).body.active).toMatchObject({ id });
    expect(await reasonsRead(owner.cookie)).toEqual([WHY_ONE]);
  });

  it('R4 P2-1: a block is read for 30 days, then no more while a number is paid', async () => {
    const { owner } = await sellerShop('block-30-days');
    const admin = await adminAccount('block-30-days');
    const first = await confirmed(owner.cookie, freshNumber('1'));
    const second = await confirmed(owner.cookie, freshNumber('3'));
    await desk(admin.cookie).block(first.id, { reason: WHY_ONE }).expect(200);
    await ageBlock(first.id, 29 * DAY);
    await age(second.id, 29 * DAY);
    expect((await seller(owner.cookie).read().expect(200)).body.active).toMatchObject({ id: second.id });
    expect(await reasonsRead(owner.cookie)).toEqual([WHY_ONE]);
    // The change that waited at the block has now been paid for 60 days.
    await ageBlock(first.id, 31 * DAY);
    await age(second.id, 31 * DAY);
    expect(await reasonsRead(owner.cookie)).toEqual([]);
  });

  it('R4 P2-1: with no number paid, the latest block older than 30 days is still read, a suspended shop’s too, not the ones before it', async () => {
    const { owner, shop } = await sellerShop('old-blocks');
    const admin = await adminAccount('old-blocks');
    const first = await confirmed(owner.cookie, freshNumber('1'));
    const second = await confirmed(owner.cookie, freshNumber('3'));
    await desk(admin.cookie).block(first.id, { reason: WHY_ONE }).expect(200);
    await desk(admin.cookie).block(second.id, { reason: WHY_TWO }).expect(200);
    await ageBlock(first.id, 61 * DAY);
    await ageBlock(second.id, 60 * DAY);
    await prisma.store.update({ where: { id: shop.id }, data: { status: 'SUSPENDED', suspendedAt: new Date() } });
    expect(await reasonsRead(owner.cookie)).toEqual([WHY_TWO]);
  });

  it('R4 P2-1: a number confirmed again since its block is not said blocked any more', async () => {
    const { owner } = await sellerShop('confirmed-again');
    const admin = await adminAccount('confirmed-again');
    const msisdn = freshNumber('1');
    const first = await confirmed(owner.cookie, msisdn);
    await desk(admin.cookie).block(first.id, { reason: WHY_ONE }).expect(200);
    await codesAgain(owner.id);
    const again = await proven(owner.cookie, msisdn);
    expect((await seller(owner.cookie).answer(again.id, true).expect(200)).body.pending.step).toBe('REVIEW');
    // Typed again is not confirmed again.
    expect(await reasonsRead(owner.cookie)).toEqual([WHY_ONE]);
    await desk(admin.cookie).decide(again.id, { confirm: true, reason: REASON }).expect(200);
    expect(await reasonsRead(owner.cookie)).toEqual([]);
    // Confirmed it was: the shop dropping the change itself does not bring the block back.
    await seller(owner.cookie).cancel(again.id).expect(200);
    expect(await reasonsRead(owner.cookie)).toEqual([]);
  });

  it('R4 P3-3: at most 20 blocks, the latest first', async () => {
    const { owner, shop } = await sellerShop('many-blocks');
    const now = Date.now();
    await prisma.payoutNumber.createMany({
      data: Array.from({ length: 21 }, (_, i) => {
        const at = new Date(now - i * 60_000);
        return { storeId: shop.id, operator: 'MTN' as const, msisdn: freshNumber(), status: 'REFUSED' as const, change: true, confirmedByShopAt: at, confirmedAt: at, activeFrom: new Date(at.getTime() + 72 * HOUR), decidedAt: at, decisionReason: `Raison ${i}` };
      }),
    });
    expect(await reasonsRead(owner.cookie)).toEqual(Array.from({ length: 20 }, (_, i) => `Raison ${i}`));
  });

  it('R4 P3-2: past the ceiling of misses, a number that can no longer be cancelled answers its true 409 without the lock; 429 is for unknown ids', async () => {
    const { owner, shop } = await sellerShop('misses-409');
    const other = await sellerShop('misses-409-other');
    const theirs = await confirmed(other.owner.cookie, freshNumber());
    process.env.PAYOUT_CANCEL_MISS_ACCOUNT_LIMIT = '1';
    try {
      const first = await confirmed(owner.cookie, freshNumber('1'));
      const second = await confirmed(owner.cookie, freshNumber('3'));
      await age(second.id, 73 * HOUR);
      await seller(owner.cookie).cancel(randomUUID()).expect(404);
      const held = await holdLock(shop.id);
      // `second` is paid since its 72 h ended, `first` replaced by it; neither is written yet.
      for (const [id, status, code] of [
        [second.id, 409, 'PAYOUT_NUMBER_ALREADY_ACTIVE'],
        [first.id, 409, 'PAYOUT_NUMBER_STALE'],
        [randomUUID(), 429, 'RATE_LIMITED'],
        [theirs.id, 429, 'RATE_LIMITED'],
      ] as const) {
        const request = await held.queued(seller(owner.cookie).cancel(id));
        expect(request.answered()).toBe(true);
        const response = await request.response;
        expect([response.status, response.body.error.code]).toEqual([status, code]);
      }
      await held.release();
    } finally {
      delete process.env.PAYOUT_CANCEL_MISS_ACCOUNT_LIMIT;
    }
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
