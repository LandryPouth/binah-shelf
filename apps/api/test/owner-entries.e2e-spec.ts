import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { MailSender } from '../src/common/mail/mail-sender.js';
import { balanceOf, credit, debit, Ledger, type LedgerLine, type LedgerOrigin } from '../src/ledger/public/index.js';
import { DisbursementJob, Disbursements, PayoutHook } from '../src/payments/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';
import { proveSecondFactor } from './fixtures/second-factor.js';
import { FakeMailSender } from './identity/account-email-helpers.js';

/**
 * Story 08-16: what the owner records of MMGate's fees and of their own withdrawals. The figures are
 * spec.md's « Numbers », written by hand: N1 (13 000 F of books, 1 000 F of delivery, 10 % + 3 % on the
 * reader, 15 690 F) paid, released and paid out three times (W0). `OwnerEntry` and the ledger are one
 * table each for the whole database: both are emptied before each test.
 */
const PREFIX = 'owner-entries-e2e-';
const ENTRIES = '/v1/admin/money/entries';
const PREVIEW = '/v1/admin/money/entries/preview';
const EXPECTED = '/v1/admin/money/expected-fee';
const REASON = 'relevé du tableau de bord';
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** The day in Douala, `days` from today. */
const dayFromToday = (days: number) => new Date(Date.now() + HOUR + days * DAY).toISOString().slice(0, 10);

describe('the owner’s fees and withdrawals (story 08-16)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ledger: Ledger;
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  let shop: { id: string };
  /** Three orders N1, then one of 4 950 F of books (3 % = 148,5 F). */
  let orders: Array<{ id: string; storeId: string }>;
  let owner: { id: string; cookie: string };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailSender).useValue(new FakeMailSender()).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    ledger = app.get(Ledger);
    shop = await world.shop('Page 237');
    orders = [];
    for (const [i, books] of [13_000, 13_000, 13_000, 4_950].entries()) orders.push(await order(`buyer-${i}`, books));
    owner = await admin('owner');
  });

  /** Lets a held call go: by the test, or after it when an expectation failed first. */
  let letGo = () => {};

  /** The ledger and the owner's rows, emptied with their triggers off: a test database only. */
  async function empty(): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const tables = ['LedgerEntry', 'LedgerTransaction', 'OwnerEntry'];
      for (const table of tables) await tx.$executeRawUnsafe(`ALTER TABLE "${table}" DISABLE TRIGGER USER`);
      await tx.orderEscrow.deleteMany();
      await tx.ledgerEntry.deleteMany();
      await tx.ledgerTransaction.deleteMany();
      await tx.ownerEntry.deleteMany({ where: { reversesId: { not: null } } });
      await tx.ownerEntry.deleteMany();
      for (const table of tables) await tx.$executeRawUnsafe(`ALTER TABLE "${table}" ENABLE TRIGGER USER`);
    });
    await prisma.auditEntry.deleteMany({ where: { subjectType: 'OwnerEntry' } });
    await prisma.order.updateMany({ where: { storeId: shop.id }, data: { paidAt: null } });
  }

  beforeEach(empty);
  afterEach(() => {
    letGo();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await empty();
    await world.cleanUp();
    await app.close();
  });

  async function order(label: string, books: number) {
    const reader = await world.reader(label);
    const copy = await world.copy(shop.id, 1, books);
    await http().put(`/v1/cart/items/${copy.id}`).set('Cookie', reader.cookie).send({ quantity: 1 }).expect(200);
    const { body } = await world.orderPickup(reader.cookie).expect(201);
    return prisma.order.findUniqueOrThrow({ where: { ref: body.ref }, select: { id: true, storeId: true } });
  }

  async function admin(label: string) {
    const account = await world.reader(label);
    await prisma.user.update({ where: { id: account.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
    await proveSecondFactor(prisma, account.id);
    return account;
  }

  const book = (origin: LedgerOrigin, lines: LedgerLine[]) => prisma.$transaction((tx) => ledger.post(tx, { origin, lines }));

  /** L1: N1 paid, its money held. */
  const paid = (o: { id: string; storeId: string }) =>
    book({ kind: 'COLLECTION', id: randomUUID() }, [debit('PROVIDER_CASH', 15_690), credit('ESCROW_HELD', 15_690, { orderId: o.id, storeId: o.storeId })]);

  /** L1, L5 and L14: paid, released (14 000 F to the shop, 1 690 F ours), paid out. */
  async function settled(o: { id: string; storeId: string }) {
    await paid(o);
    await book({ kind: 'ESCROW_RELEASE', id: o.id }, [
      debit('ESCROW_HELD', 15_690, { orderId: o.id, storeId: o.storeId }),
      credit('SHOP_AVAILABLE', 14_000, { storeId: o.storeId }),
      credit('PLATFORM_REVENUE', 1690),
    ]);
    const disbursement = randomUUID();
    await book({ kind: 'PAYOUT_QUEUED', id: disbursement }, [debit('SHOP_AVAILABLE', 14_000, { storeId: o.storeId }), credit('PAYOUT_IN_FLIGHT', 14_000, { storeId: o.storeId })]);
    await book({ kind: 'PAYOUT_SETTLED', id: disbursement }, [debit('PAYOUT_IN_FLIGHT', 14_000, { storeId: o.storeId }), credit('PROVIDER_CASH', 14_000)]);
  }

  /** W0: 47 070 received, 42 000 paid out: cash 5 070, revenue 5 070. */
  async function w0() {
    for (const o of orders.slice(0, 3)) await settled(o);
  }

  /** A shop refunded after its payout: it owes 3 000 F until its next sales pay it back. */
  const shopOwes3000 = () =>
    book({ kind: 'REFUND_OWED', id: randomUUID() }, [
      debit('SHOP_AVAILABLE', 3000, { orderId: orders[0]!.id, storeId: orders[0]!.storeId }),
      credit('REFUNDS_PENDING', 3000, { orderId: orders[0]!.id }),
    ]);

  type Who = { cookie: string };
  type Body = Record<string, unknown>;
  type Entry = Body & { id: string };
  const fee = (amountXaf: number, periodFrom = '2026-03-01', periodTo = '2026-03-15', more: Body = {}): Entry => ({ id: randomUUID(), kind: 'FEE', amountXaf, periodFrom, periodTo, reason: REASON, ...more });
  const withdrawal = (amountXaf: number, more: Body = {}): Entry => ({ id: randomUUID(), kind: 'WITHDRAWAL', amountXaf, reason: REASON, ...more });
  const post = (body: Body, who: Who = owner) => http().post(ENTRIES).set('Cookie', who.cookie).send(body);
  const record = async (body: Body) => (await post(body).expect(200)).body;
  const undoOf = (entryId: string, body: Body = { id: randomUUID(), reason: 'tapée par erreur' }, who: Who = owner) => http().post(`${ENTRIES}/${entryId}/undo`).set('Cookie', who.cookie).send(body);
  const page = async (query: Body = {}) => (await http().get(ENTRIES).query(query).set('Cookie', owner.cookie).expect(200)).body;
  const preview = async (query: Body) => (await http().get(PREVIEW).query(query).set('Cookie', owner.cookie).expect(200)).body;
  const expected = (from: string, to: string) => http().get(EXPECTED).query({ from, to }).set('Cookie', owner.cookie);
  const refused = async (body: Body) => (await post(body).expect(409)).body.error;

  const rows = () => prisma.ownerEntry.findMany({ orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  const lines = () => prisma.auditEntry.findMany({ where: { subjectType: 'OwnerEntry' }, orderBy: [{ createdAt: 'asc' }] });
  const entries = async (originId: unknown) =>
    (await prisma.ledgerEntry.findMany({ where: { transaction: { originId: originId as string } }, include: { transaction: true } }))
      .map((e) => [e.transaction.originKind, e.account, Number(e.amountXaf)] as const)
      .sort((a, b) => a[2] - b[2]);
  const ownerTransactions = () => prisma.ledgerTransaction.count({ where: { originKind: { in: ['PROVIDER_FEE', 'OWNER_WITHDRAWAL'] } } });
  const written = async () => ({ rows: (await rows()).length, lines: (await lines()).length, entries: await ownerTransactions() });
  const NOTHING = { rows: 0, lines: 0, entries: 0 };
  const balances = async () => ({
    cash: await balanceOf(prisma, 'PROVIDER_CASH'),
    fees: await balanceOf(prisma, 'PROVIDER_FEES'),
    withdrawn: await balanceOf(prisma, 'OWNER_WITHDRAWN'),
    revenue: await balanceOf(prisma, 'PLATFORM_REVENUE'),
  });

  /** Holds the next ledger booking: its transaction, the row and the journal line written, not committed. */
  function holdBooking() {
    let entered = () => {};
    const inside = new Promise<void>((resolve) => (entered = resolve));
    const released = new Promise<void>((resolve) => (letGo = resolve));
    const original = ledger.post.bind(ledger);
    vi.spyOn(ledger, 'post').mockImplementationOnce(async (...args) => {
      entered();
      await released;
      return original(...args);
    });
    return { inside, release: () => letGo() };
  }

  type Reply = { status: number; body: { error?: { code: string; details?: unknown } } };
  /**
   * `second` asked while `first` is inside its transaction, two database sessions: `waited` says the
   * second was seen waiting for the database before the first was let go.
   */
  async function together(first: () => PromiseLike<Reply>, second: () => PromiseLike<Reply>) {
    const held = holdBooking();
    const one = Promise.resolve(first());
    const early = await Promise.race([held.inside.then(() => null), one]);
    if (early) throw new Error(`the first request ended without booking: ${early.status} ${JSON.stringify(early.body)}`);
    let ended = false;
    const two = Promise.resolve(second()).finally(() => (ended = true));
    let waited = false;
    const deadline = Date.now() + 3_000;
    while (!ended && !waited && Date.now() < deadline) {
      const blocked = await prisma.$queryRaw<unknown[]>`SELECT 1 FROM pg_stat_activity WHERE "datname" = current_database() AND cardinality(pg_blocking_pids("pid")) > 0`;
      waited = blocked.length > 0;
    }
    held.release();
    return { first: await one, second: await two, waited };
  }

  it('AC 1: a withdrawal of 3 000 F leaves the cash for « retiré »; revenue stays, « à vous » reads 708, one journal line holds both figures and the reason', async () => {
    await w0();
    expect((await page()).yourShareXaf).toBe(5070);
    await record(fee(1362));
    const body = withdrawal(3000, { reason: '  retrait   du mois  ' });
    const after = await record(body);
    expect(after).toMatchObject({ yourShareXaf: 708, shortXaf: 0 });
    expect(await entries(body.id)).toEqual([
      ['OWNER_WITHDRAWAL', 'PROVIDER_CASH', -3000],
      ['OWNER_WITHDRAWAL', 'OWNER_WITHDRAWN', 3000],
    ]);
    expect(await balances()).toEqual({ cash: 708, fees: 1362, withdrawn: 3000, revenue: 5070 });
    const row = await prisma.ownerEntry.findUniqueOrThrow({ where: { id: body.id as string } });
    expect(row).toMatchObject({ kind: 'WITHDRAWAL', amountXaf: 3000, periodFrom: null, periodTo: null, reversesId: null, reason: 'retrait du mois', createdById: owner.id });
    expect(Math.abs(row.createdAt.getTime() - Date.now())).toBeLessThan(60_000);
    const journal = (await lines()).filter((line) => line.subjectId === body.id);
    expect(journal).toHaveLength(1);
    expect(journal[0]).toMatchObject({ action: 'OWNER_WITHDRAWAL_BOOKED', actorId: owner.id, reason: 'retrait du mois', before: { yourShareXaf: 3708 }, after: { yourShareXaf: 708, amountXaf: 3000 } });
    expect(after.items[0]).toMatchObject({ id: body.id, kind: 'WITHDRAWAL', amountXaf: 3000, periodFrom: null, periodTo: null, reason: 'retrait du mois', actor: { type: 'you', name: null }, reversesId: null, reversesAt: null, undoneAt: null });
  });

  it('AC 2: one franc above « à vous » is refused with the amount possible; money held for a reader cannot be withdrawn; nothing is written', async () => {
    await w0();
    await record(fee(1362));
    await record(withdrawal(3000));
    const kept = await written();
    expect(await refused(withdrawal(709))).toMatchObject({ code: 'ABOVE_YOUR_SHARE', details: { amountXaf: 708 } });
    expect(await written()).toEqual(kept);

    await empty();
    await paid(orders[0]!);
    expect(await refused(withdrawal(1))).toMatchObject({ code: 'ABOVE_YOUR_SHARE', details: { amountXaf: 0 } });
    expect(await written()).toEqual(NOTHING);
    expect(await balances()).toEqual({ cash: 15_690, fees: 0, withdrawn: 0, revenue: 0 });
  });

  it('AC 3: a shop owing 3 000 F leaves 708 F to withdraw, not 709', async () => {
    await w0();
    await record(fee(1362));
    await shopOwes3000();
    expect((await page()).yourShareXaf).toBe(708);
    expect(await refused(withdrawal(709))).toMatchObject({ code: 'ABOVE_YOUR_SHARE', details: { amountXaf: 708 } });
    expect((await record(withdrawal(708))).yourShareXaf).toBe(0);
  });

  it('AC 3: two withdrawals of 2 000 F at the same time with 3 708 F possible: one is recorded, the other refused', async () => {
    await w0();
    await record(fee(1362));
    const { first, second, waited } = await together(
      () => post(withdrawal(2000, { confirmed: true })),
      () => post(withdrawal(2000, { confirmed: true })),
    );
    expect(waited).toBe(true);
    expect([first.status, second.status]).toEqual([200, 409]);
    expect(second.body.error).toMatchObject({ code: 'ABOVE_YOUR_SHARE', details: { amountXaf: 1708 } });
    expect(await balances()).toEqual({ cash: 1708, fees: 1362, withdrawn: 2000, revenue: 5070 });
    expect(await written()).toEqual({ rows: 2, lines: 2, entries: 2 });
  });

  it('AC 4: a fee is debited to the fees and credited to the cash; recorded 1 362, expected 1 170, gap +192', async () => {
    await w0();
    // Paid from the 1st at 00:00 to the 15th at 23:59 in Douala; the 4th order one instant after.
    const paidAt = ['2026-02-28T23:00:00.000Z', '2026-03-10T12:00:00.000Z', '2026-03-15T22:59:59.999Z', '2026-03-15T23:00:00.000Z'];
    for (const [i, at] of paidAt.entries()) await prisma.order.update({ where: { id: orders[i]!.id }, data: { paidAt: new Date(at) } });
    expect(await preview({ kind: 'FEE', amountXaf: 1362, from: '2026-03-01', to: '2026-03-15' })).toEqual({ yourShareXaf: 5070, yourShareAfterXaf: 3708, refusal: null, expected: { expectedXaf: 1170, gapXaf: 192 } });
    expect(await written()).toEqual(NOTHING);

    const body = fee(1362);
    const after = await record(body);
    expect(after.yourShareXaf).toBe(3708);
    expect(after.items[0]).toMatchObject({ kind: 'FEE', amountXaf: 1362, periodFrom: '2026-03-01', periodTo: '2026-03-15' });
    expect(await entries(body.id)).toEqual([
      ['PROVIDER_FEE', 'PROVIDER_CASH', -1362],
      ['PROVIDER_FEE', 'PROVIDER_FEES', 1362],
    ]);
    expect(await balances()).toEqual({ cash: 3708, fees: 1362, withdrawn: 0, revenue: 5070 });
    expect((await lines())[0]).toMatchObject({ action: 'PROVIDER_FEE_BOOKED', before: { yourShareXaf: 5070 }, after: { yourShareXaf: 3708, amountXaf: 1362 } });
    expect((await expected('2026-03-01', '2026-03-15').expect(200)).body).toEqual({ expectedXaf: 1170, recordedXaf: 1362, gapXaf: 192 });
    // 4 950 F at 3 % is 148,5 F: half up, 149. The fee of the 15 days is not wholly in this one.
    expect((await expected('2026-03-16', '2026-03-16').expect(200)).body).toEqual({ expectedXaf: 149, recordedXaf: 0, gapXaf: -149 });
    // No order paid then.
    expect((await expected('2026-01-01', '2026-01-31').expect(200)).body).toEqual({ expectedXaf: 0, recordedXaf: 0, gapXaf: 0 });
  });

  it('AC 4: a fee of 13 620 F with 5 070 F in cash is refused (the cash would be −8 550)', async () => {
    await w0();
    expect(await refused(fee(13_620))).toMatchObject({ code: 'ABOVE_CASH', details: { amountXaf: 5070 } });
    expect(await written()).toEqual(NOTHING);
    expect(await preview({ kind: 'FEE', amountXaf: 13_620, from: '2026-03-01', to: '2026-03-15' })).toMatchObject({ refusal: { code: 'ABOVE_CASH', amountXaf: 5070 } });
  });

  it('AC 5: the days of two fees never overlap, except with one undone; a day is recorded once it is over', async () => {
    await w0();
    const first = fee(100, '2026-01-01', '2026-01-15');
    await record(first);
    for (const [from, to] of [['2026-01-15', '2026-01-20'], ['2025-12-20', '2026-01-01'], ['2026-01-05', '2026-01-06'], ['2025-12-01', '2026-02-01']])
      expect(await refused(fee(101, from, to)), `${from} ${to}`).toMatchObject({ code: 'PERIOD_OVERLAP' });
    await record(fee(102, '2026-01-16', '2026-01-20'));
    await record(fee(103, '2025-12-20', '2025-12-31'));
    for (const to of [dayFromToday(0), dayFromToday(3)]) expect(await refused(fee(104, dayFromToday(-3), to)), to).toMatchObject({ code: 'PERIOD_NOT_OVER' });
    await record(fee(105, dayFromToday(-1), dayFromToday(-1)));
    expect((await page()).lastOverDay).toBe(dayFromToday(-1));
    await undoOf(first.id).expect(200);
    await record(fee(106, '2026-01-01', '2026-01-15'));
  });

  it('AC 6: the same request sent again writes one row, one entry, one journal line', async () => {
    await w0();
    const body = withdrawal(3000);
    const first = await record(body);
    const again = await record(body);
    expect(again.yourShareXaf).toBe(first.yourShareXaf);
    const paidFee = fee(1362);
    await record(paidFee);
    // Also without « confirmed », with it, and with the id in capitals.
    await record({ ...paidFee, confirmed: true });
    await record({ ...paidFee, id: (paidFee.id as string).toUpperCase() });
    expect(await written()).toEqual({ rows: 2, lines: 2, entries: 2 });
    expect(await balances()).toEqual({ cash: 708, fees: 1362, withdrawn: 3000, revenue: 5070 });
  });

  it('AC 6: two tabs with the same id at the same time: one row, one entry, one journal line, both answered', async () => {
    await w0();
    const body = withdrawal(3000);
    const { first, second, waited } = await together(
      () => post(body),
      () => post(body),
    );
    expect(waited).toBe(true);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(await written()).toEqual({ rows: 1, lines: 1, entries: 1 });
    expect(await balances()).toMatchObject({ cash: 2070, withdrawn: 3000 });
  });

  it('AC 7: the same id with another content is refused and nothing moves', async () => {
    await w0();
    const body = fee(1362);
    await record(body);
    const kept = await written();
    for (const other of [{ amountXaf: 1363 }, { reason: 'une autre raison' }, { periodFrom: '2026-03-02' }, { periodTo: '2026-03-14' }])
      expect(await refused({ ...body, ...other }), JSON.stringify(other)).toMatchObject({ code: 'ENTRY_ID_TAKEN' });
    expect(await refused(withdrawal(1362, { id: body.id }))).toMatchObject({ code: 'ENTRY_ID_TAKEN' });
    expect(await written()).toEqual(kept);
    expect(await balances()).toMatchObject({ cash: 3708, fees: 1362 });
  });

  it('AC 7: another id, same kind and amount within 24 h, asks first; confirmed, it is recorded', async () => {
    await w0();
    await record(withdrawal(1000));
    const again = withdrawal(1000);
    expect(await refused(again)).toMatchObject({ code: 'SAME_ENTRY_RECENTLY', details: { amountXaf: 1000 } });
    expect(await written()).toEqual({ rows: 1, lines: 1, entries: 1 });
    await record({ ...again, confirmed: true });
    expect(await written()).toEqual({ rows: 2, lines: 2, entries: 2 });
    // Another kind or another amount asks nothing.
    await record(fee(1000));
    await record(withdrawal(1001));
  });

  it('AC 7: an entry of 25 h ago asks nothing, one of 23 h ago does; an undone one asks nothing', async () => {
    await w0();
    const at = (ago: number, amountXaf: number) =>
      prisma.ownerEntry.create({ data: { id: randomUUID(), kind: 'WITHDRAWAL', amountXaf, reason: REASON, createdById: owner.id, createdAt: new Date(Date.now() - ago) } });
    await at(25 * HOUR, 500);
    await at(23 * HOUR, 600);
    await record(withdrawal(500));
    expect(await refused(withdrawal(600))).toMatchObject({ code: 'SAME_ENTRY_RECENTLY' });
    const wrong = withdrawal(700);
    await record(wrong);
    await undoOf(wrong.id).expect(200);
    await record(withdrawal(700));
  });

  it('AC 8: an undo writes the reverse entry under its own origin; the first row and entry do not change', async () => {
    await w0();
    await record(fee(1362));
    const body = withdrawal(3000);
    await record(body);
    const first = await prisma.ownerEntry.findUniqueOrThrow({ where: { id: body.id as string } });
    const firstEntry = await entries(body.id);

    const undo = { id: randomUUID(), reason: 'retrait jamais fait' };
    const after = (await undoOf(body.id, undo).expect(200)).body;
    expect(after.yourShareXaf).toBe(3708);
    expect(await entries(undo.id)).toEqual([
      ['OWNER_WITHDRAWAL', 'OWNER_WITHDRAWN', -3000],
      ['OWNER_WITHDRAWAL', 'PROVIDER_CASH', 3000],
    ]);
    expect(await balances()).toEqual({ cash: 3708, fees: 1362, withdrawn: 0, revenue: 5070 });
    expect(await prisma.ownerEntry.findUniqueOrThrow({ where: { id: body.id as string } })).toEqual(first);
    expect(await entries(body.id)).toEqual(firstEntry);
    const row = await prisma.ownerEntry.findUniqueOrThrow({ where: { id: undo.id } });
    expect(row).toMatchObject({ kind: 'WITHDRAWAL', amountXaf: 3000, reversesId: body.id, reason: 'retrait jamais fait' });
    expect((await lines()).find((line) => line.subjectId === undo.id)).toMatchObject({ action: 'OWNER_ENTRY_UNDONE', reason: 'retrait jamais fait', before: { yourShareXaf: 708 }, after: { yourShareXaf: 3708, amountXaf: 3000, kind: 'WITHDRAWAL', reversesId: body.id } });
    const byId = new Map(after.items.map((item: { id: string }) => [item.id, item]));
    expect(byId.get(undo.id)).toMatchObject({ reversesId: body.id, reversesAt: first.createdAt.toISOString(), undoneAt: null });
    expect(byId.get(body.id)).toMatchObject({ reversesId: null, undoneAt: row.createdAt.toISOString() });

    // The same request again: done, nothing written. Another undo, or the undo of the undo: refused.
    const kept = await written();
    await undoOf(body.id, undo).expect(200);
    expect((await undoOf(body.id).expect(409)).body.error.code).toBe('ENTRY_ALREADY_UNDONE');
    expect((await undoOf(undo.id).expect(409)).body.error.code).toBe('ENTRY_NOT_UNDOABLE');
    expect((await undoOf(body.id, { id: body.id, reason: 'tapée par erreur' }).expect(409)).body.error.code).toBe('ENTRY_ID_TAKEN');
    expect((await undoOf(body.id, { ...undo, reason: 'une autre raison' }).expect(409)).body.error.code).toBe('ENTRY_ID_TAKEN');
    expect((await undoOf(randomUUID()).expect(404)).body.error.code).toBe('ENTRY_NOT_FOUND');
    await undoOf('nope').expect(400);
    expect(await written()).toEqual(kept);
  });

  it('AC 8: two undos of a row at the same time: one written, one refused', async () => {
    await w0();
    const body = fee(1362);
    await record(body);
    const { first, second, waited } = await together(
      () => undoOf(body.id),
      () => undoOf(body.id),
    );
    expect(waited).toBe(true);
    expect([first.status, second.status]).toEqual([200, 409]);
    expect(second.body.error!.code).toBe('ENTRY_ALREADY_UNDONE');
    expect(await written()).toEqual({ rows: 2, lines: 2, entries: 2 });
    expect(await balances()).toMatchObject({ cash: 5070, fees: 0 });
  });

  it('AC 9: a withdrawal and a fee at the same time queue; the second is judged on what the first left', async () => {
    await w0();
    const feeFirst = await together(
      () => post(fee(1362)),
      () => post(withdrawal(5070)),
    );
    expect(feeFirst.waited).toBe(true);
    expect([feeFirst.first.status, feeFirst.second.status]).toEqual([200, 409]);
    expect(feeFirst.second.body.error).toMatchObject({ code: 'ABOVE_YOUR_SHARE', details: { amountXaf: 3708 } });
    expect(await balances()).toEqual({ cash: 3708, fees: 1362, withdrawn: 0, revenue: 5070 });

    await empty();
    await w0();
    const withdrawalFirst = await together(
      () => post(withdrawal(5070)),
      () => post(fee(1362)),
    );
    expect(withdrawalFirst.waited).toBe(true);
    expect([withdrawalFirst.first.status, withdrawalFirst.second.status]).toEqual([200, 409]);
    expect(withdrawalFirst.second.body.error).toMatchObject({ code: 'ABOVE_CASH', details: { amountXaf: 0 } });
    expect(await balances()).toEqual({ cash: 0, fees: 0, withdrawn: 5070, revenue: 5070 });
  });

  it('a fee may leave « à vous » short: it reads 0, with what is missing, and nothing can be withdrawn', async () => {
    await w0();
    await record(withdrawal(5070));
    await paid(orders[0]!);
    await record(fee(1000));
    expect(await page()).toMatchObject({ yourShareXaf: 0, shortXaf: 1000 });
    expect(await refused(withdrawal(1))).toMatchObject({ code: 'ABOVE_YOUR_SHARE', details: { amountXaf: 0 } });
    expect((await lines()).at(-1)).toMatchObject({ before: { yourShareXaf: 0 }, after: { yourShareXaf: 0, amountXaf: 1000 } });
  });

  it('AC 11: a reader, a seller, a visitor get 404 and an admin without the second factor 403, on every route; nothing is written', async () => {
    await w0();
    const reader = await world.reader('lectrice');
    const seller = await world.reader('libraire');
    await prisma.user.update({ where: { id: seller.id }, data: { role: 'SELLER', emailVerifiedAt: new Date() } });
    const unproven = await world.reader('admin-unproven');
    await prisma.user.update({ where: { id: unproven.id }, data: { role: 'ADMIN', emailVerifiedAt: new Date() } });
    const body = withdrawal(3000);
    const routes = (cookie: string) => [
      http().get(ENTRIES).set('Cookie', cookie),
      http().get(PREVIEW).query({ kind: 'WITHDRAWAL', amountXaf: 1 }).set('Cookie', cookie),
      http().get(EXPECTED).query({ from: '2026-03-01', to: '2026-03-15' }).set('Cookie', cookie),
      post(body, { cookie }),
      undoOf(randomUUID(), { id: randomUUID(), reason: REASON }, { cookie }),
    ];
    for (const cookie of [reader.cookie, seller.cookie, '']) for (const route of routes(cookie)) await route.expect(404);
    for (const route of routes(unproven.cookie)) expect((await route.expect(403)).body.error.code).toBe('SECOND_FACTOR_REQUIRED');
    expect(await written()).toEqual(NOTHING);
  });

  it('AC 12: a ledger line that fails or is refused leaves no row and no journal line', async () => {
    await w0();
    vi.spyOn(ledger, 'post').mockRejectedValueOnce(new Error('ledger down'));
    await post(withdrawal(3000)).expect(500);
    expect(await written()).toEqual(NOTHING);

    // The origin already holds other lines: `post` refuses.
    const body = fee(1362);
    await book({ kind: 'PROVIDER_FEE', id: body.id as string }, [debit('PROVIDER_FEES', 1), credit('PROVIDER_CASH', 1)]);
    await post(body).expect(500);
    expect(await written()).toEqual({ rows: 0, lines: 0, entries: 1 });
    // And an undo the ledger fails leaves its row undoable.
    const kept = withdrawal(100);
    await record(kept);
    vi.spyOn(ledger, 'post').mockRejectedValueOnce(new Error('ledger down'));
    await undoOf(kept.id).expect(500);
    expect((await rows()).map((row) => row.id)).toEqual([kept.id]);
    await undoOf(kept.id).expect(200);
  });

  it('AC 12: the row, its journal line and its ledger entry are written by one database transaction', async () => {
    await w0();
    const body = withdrawal(100);
    await record(body);
    const undo = { id: randomUUID(), reason: 'tapée par erreur' };
    await undoOf(body.id, undo).expect(200);
    for (const id of [body.id, undo.id]) {
      // `xmin` is the transaction that wrote the version of a row.
      const written = await prisma.$queryRaw<Array<{ by: string }>>`
        SELECT xmin::text AS "by" FROM "OwnerEntry" WHERE "id" = ${id}::uuid
        UNION ALL SELECT xmin::text FROM "AuditEntry" WHERE "subjectId" = ${id}::uuid
        UNION ALL SELECT xmin::text FROM "LedgerTransaction" WHERE "originId" = ${id}::uuid`;
      expect(written).toHaveLength(3);
      expect(new Set(written.map((row) => row.by)).size, JSON.stringify(written)).toBe(1);
    }
  });

  it('refuses what is not one of the two entries: the client chooses no account, side, author nor date', async () => {
    await w0();
    const good = withdrawal(100);
    const bad: Body[] = [
      { ...good, amountXaf: 0 },
      { ...good, amountXaf: -100 },
      { ...good, amountXaf: 1.5 },
      { ...good, amountXaf: '100' },
      { ...good, amountXaf: 100_000_001 },
      { ...good, id: 'un' },
      { ...good, kind: 'CORRECTION' },
      { ...good, reason: 'trop bref' },
      { ...good, reason: 'x'.repeat(301) },
      { ...good, reason: 'retrait\u200Bdu mois' },
      // Half of a pair: the database would keep another text, and the same request sent again would be refused.
      { ...good, reason: 'retrait \uD800du mois' },
      { ...good, periodFrom: '2026-03-01', periodTo: '2026-03-02' },
      { ...good, confirmed: 'oui' },
      { ...good, account: 'PROVIDER_CASH' },
      { ...good, side: 'DEBIT' },
      { ...good, createdById: owner.id },
      { ...good, createdAt: '2020-01-01T00:00:00.000Z' },
      { ...good, reversesId: randomUUID() },
      { ...fee(100), periodFrom: undefined },
      { ...fee(100), periodTo: undefined },
      { ...fee(100), periodFrom: '2026-02-30' },
      { ...fee(100), periodFrom: '2026-03-01T00:00:00Z' },
      fee(100, '2026-03-15', '2026-03-01'),
    ];
    for (const body of bad) expect((await post(body).expect(400)).body.error.code, JSON.stringify(body)).toBe('VALIDATION_FAILED');
    for (const query of [{ from: '2026-01-01', to: '2026-04-03' }, { from: '2026-03-02', to: '2026-03-01' }, { from: 'x', to: '2026-03-01' }, { to: '2026-03-01' }])
      expect((await http().get(EXPECTED).query(query).set('Cookie', owner.cookie).expect(400)).body.error.code, JSON.stringify(query)).toBe('VALIDATION_FAILED');
    // 92 days, both included.
    await expected('2026-01-01', '2026-04-02').expect(200);
    await http().get(ENTRIES).query({ after: 'nope' }).set('Cookie', owner.cookie).expect(400);
    expect(await written()).toEqual(NOTHING);
  });

  it('lists 30 rows a page, newest first, and says since when fees are not recorded', async () => {
    expect(await page()).toEqual({ yourShareXaf: 0, shortXaf: 0, lastOverDay: dayFromToday(-1), firstUncoveredDay: null, feesNotRecordedSince: null, items: [], nextCursor: null });
    const at = new Date('2026-03-01T10:00:00.000Z');
    const ids = Array.from({ length: 31 }, () => randomUUID()).sort();
    // The same instant for all: the id breaks the tie.
    await prisma.ownerEntry.createMany({ data: ids.map((id) => ({ id, kind: 'WITHDRAWAL' as const, amountXaf: 1, reason: REASON, createdById: owner.id, createdAt: at })) });
    const first = await page();
    expect(first.items.map((item: { id: string }) => item.id)).toEqual([...ids].reverse().slice(0, 30));
    const second = await page({ after: first.nextCursor });
    expect(second.items.map((item: { id: string }) => item.id)).toEqual([ids[0]]);
    expect(second.nextCursor).toBeNull();

    // Money first received 20 days ago, no fee recorded: since that day.
    await empty();
    await paid(orders[0]!);
    expect((await page()).feesNotRecordedSince).toBeNull();
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('ALTER TABLE "LedgerTransaction" DISABLE TRIGGER USER');
      await tx.ledgerTransaction.updateMany({ data: { createdAt: new Date(Date.now() - 20 * DAY) } });
      await tx.$executeRawUnsafe('ALTER TABLE "LedgerTransaction" ENABLE TRIGGER USER');
    });
    expect((await page()).feesNotRecordedSince).toBe(dayFromToday(-20));
    // A fee up to 9 days ago leaves 8 days that are over: still late; up to 8 days ago, 7: not late.
    const late = fee(100, dayFromToday(-20), dayFromToday(-9));
    await record(late);
    expect((await page()).feesNotRecordedSince).toBe(dayFromToday(-8));
    await record(fee(101, dayFromToday(-8), dayFromToday(-8)));
    expect((await page()).feesNotRecordedSince).toBeNull();
    // Undone, the last day covered is again the one before.
    const last = (await page()).items[0];
    await undoOf(last.id).expect(200);
    expect((await page()).feesNotRecordedSince).toBe(dayFromToday(-8));
  });

  /** The first money, written `days` ago. */
  async function firstMoneyDaysAgo(days: number) {
    await paid(orders[0]!);
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('ALTER TABLE "LedgerTransaction" DISABLE TRIGGER USER');
      await tx.ledgerTransaction.updateMany({ data: { createdAt: new Date(Date.now() - days * DAY) } });
      await tx.$executeRawUnsafe('ALTER TABLE "LedgerTransaction" ENABLE TRIGGER USER');
    });
  }
  const lateSince = async () => (await page()).feesNotRecordedSince;

  it('a hole before the first recorded period is still late, and a period that old can be recorded', async () => {
    await firstMoneyDaysAgo(200);
    await record(fee(100, dayFromToday(-7), dayFromToday(-1)));
    expect(await lateSince()).toBe(dayFromToday(-200));
    // The first 92 days of the hole: the warning moves to the day after.
    await record(fee(101, dayFromToday(-200), dayFromToday(-109)));
    expect(await lateSince()).toBe(dayFromToday(-108));
  });

  it('a hole between two recorded periods is late; an undone period is a hole again', async () => {
    await firstMoneyDaysAgo(40);
    await record(fee(100, dayFromToday(-40), dayFromToday(-31)));
    await record(fee(101, dayFromToday(-15), dayFromToday(-1)));
    expect(await lateSince()).toBe(dayFromToday(-30));
    const middle = fee(102, dayFromToday(-30), dayFromToday(-16));
    await record(middle);
    expect(await lateSince()).toBeNull();
    await undoOf(middle.id).expect(200);
    expect(await lateSince()).toBe(dayFromToday(-30));
  });

  it('an old hole of a few days is not warned of, and its first day is still told', async () => {
    await firstMoneyDaysAgo(40);
    await record(fee(100, dayFromToday(-40), dayFromToday(-31)));
    const old = fee(101, dayFromToday(-30), dayFromToday(-28));
    await record(old);
    await record(fee(102, dayFromToday(-27), dayFromToday(-1)));
    expect(await page()).toMatchObject({ firstUncoveredDay: null, feesNotRecordedSince: null });
    // Three days: under the 7 of the warning, still to be typed again from the page.
    await undoOf(old.id).expect(200);
    expect(await page()).toMatchObject({ firstUncoveredDay: dayFromToday(-30), feesNotRecordedSince: null });
  });

  it('a fee covers 92 days at most, recorded as previewed and compared', async () => {
    await w0();
    // 1 January to 3 April 2026 is 93 days.
    expect((await post(fee(100, '2026-01-01', '2026-04-03')).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    const query = { kind: 'FEE', amountXaf: 100, from: '2026-01-01', to: '2026-04-03' };
    expect((await http().get(PREVIEW).query(query).set('Cookie', owner.cookie).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    expect(await rows()).toEqual([]);
    await preview({ ...query, to: '2026-04-02' });
    await record(fee(100, '2026-01-01', '2026-04-02'));
  });

  // Story 08-14's money going out. 08-06's hook is replaced by its ledger entries alone: three
  // payouts of one shop at once, which its table refuses. « Under way » with the row, then « confirmed » or « returned ».
  it('a payout queued, sent, refused or left unknown with everything stopped changes neither « à vous » nor what is missing; only the cash follows a confirmed one', async () => {
    const [doors, job] = [app.get(Disbursements), app.get(DisbursementJob)];
    const shopLines = (debited: 'SHOP_AVAILABLE' | 'PAYOUT_IN_FLIGHT', credited: 'SHOP_AVAILABLE' | 'PAYOUT_IN_FLIGHT' | 'PROVIDER_CASH', storeId: string) => [
      debit(debited, 14_000, { storeId }),
      credit(credited, 14_000, credited === 'PROVIDER_CASH' ? {} : { storeId }),
    ];
    const hook = app.get(PayoutHook);
    vi.spyOn(hook, 'maySend').mockResolvedValue(true);
    vi.spyOn(hook, 'settled').mockImplementation(async (tx, { id, outcome }) => {
      if (outcome === 'paid') await ledger.post(tx, { origin: { kind: 'PAYOUT_SETTLED', id }, lines: shopLines('PAYOUT_IN_FLIGHT', 'PROVIDER_CASH', shop.id) });
      if (outcome === 'failed') await ledger.post(tx, { origin: { kind: 'PAYOUT_RETURNED', id }, lines: shopLines('PAYOUT_IN_FLIGHT', 'SHOP_AVAILABLE', shop.id) });
    });
    /** No payout row left and the gate open, for the files that follow on this database. */
    const clear = async () => {
      await prisma.providerOperation.deleteMany({ where: { kind: 'DISBURSE' } });
      await prisma.disbursement.deleteMany();
      await prisma.moneyOutGate.updateMany({ data: { stoppedAt: null, stopCode: null, stopId: null, stopDisbursementId: null, alertedAt: null } });
    };
    await clear();
    try {
      // Three orders N1 released and not paid out: 47 070 in cash, 42 000 the shop's, 5 070 ours.
      for (const o of orders.slice(0, 3)) {
        await paid(o);
        await book({ kind: 'ESCROW_RELEASE', id: o.id }, [
          debit('ESCROW_HELD', 15_690, { orderId: o.id, storeId: o.storeId }),
          credit('SHOP_AVAILABLE', 14_000, { storeId: o.storeId }),
          credit('PLATFORM_REVENUE', 1690),
        ]);
      }
      /** What the page and a confirmation read: « à vous », what is missing, the late fees, and the most a withdrawal and a fee may be. */
      const figures = async () => {
        const { yourShareXaf, shortXaf, firstUncoveredDay, feesNotRecordedSince } = await page();
        const tooMuch = await preview({ kind: 'WITHDRAWAL', amountXaf: 100_000 });
        const aboveCash = await preview({ kind: 'FEE', amountXaf: 100_000, from: dayFromToday(-2), to: dayFromToday(-1) });
        return { yourShareXaf, shortXaf, firstUncoveredDay, feesNotRecordedSince, mostWithdrawn: tooMuch.refusal.amountXaf, cash: aboveCash.refusal.amountXaf };
      };
      const before = await figures();
      expect(before).toEqual({ yourShareXaf: 5070, shortXaf: 0, firstUncoveredDay: null, feesNotRecordedSince: null, mostWithdrawn: 5070, cash: 47_070 });

      // By the last digit the simulated provider pays (0), refuses the number (8), or never answers (9).
      const queued: string[] = [];
      for (const msisdn of ['671730160', '671730168', '671730169']) {
        queued.push(
          await prisma.$transaction(async (tx) => {
            const { id } = await doors.queue(tx, { kind: 'SHOP', originId: randomUUID(), operator: 'MTN', msisdn, amountXaf: 14_000 });
            await ledger.post(tx, { origin: { kind: 'PAYOUT_QUEUED', id }, lines: shopLines('SHOP_AVAILABLE', 'PAYOUT_IN_FLIGHT', shop.id) });
            return id;
          }),
        );
      }
      const statuses = async () => Promise.all(queued.map(async (id) => (await prisma.disbursement.findUniqueOrThrow({ where: { id }, select: { status: true } })).status));
      expect(await statuses()).toEqual(['QUEUED', 'QUEUED', 'QUEUED']);
      expect(await figures()).toEqual(before);

      await job.tick();
      expect(await statuses()).toEqual(['IN_PROGRESS', 'FAILED', 'UNKNOWN']);
      expect(await doors.gate()).toMatchObject({ stopped: true, stopCode: 'UNKNOWN_ANSWER' });
      expect(await figures()).toEqual(before);

      // Stopped, what was already sent is still followed: 402, then 400.
      for (let run = 1; run <= 2; run++) await job.tick((time) => new Date(time.getTime() + run * HOUR));
      expect(await statuses()).toEqual(['SUCCEEDED', 'FAILED', 'UNKNOWN']);
      expect(await figures()).toEqual({ ...before, cash: 33_070 });

      // The owner's records do not wait for the money to go out again.
      expect(await record(withdrawal(5070))).toMatchObject({ yourShareXaf: 0, shortXaf: 0 });
    } finally {
      await clear();
    }
  });
});
