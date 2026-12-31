import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { mailRetry } from '../src/common/mail/deliver-later.js';
import type { MailMessage } from '../src/common/mail/mail-sender.js';
import { MailSender } from '../src/common/mail/mail-sender.js';
import { OrderPayments } from '../src/orders/public/index.js';
import { shopContacts } from '../src/shops/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cartWorld } from './fixtures/cart-world.js';
import { FakeMailSender } from './identity/account-email-helpers.js';

/** This file's own prefix: test files sharing the database clean up only their own rows. */
const PREFIX = 'new-order-email-e2e-';

/** Long enough for a detached send to have happened if it was going to (the negative cases). */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 400));

describe('new-order email (story 14-05): the shop owner learns of each paid order, once', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let payments: OrderPayments;
  const mail = new FakeMailSender();
  const world = cartWorld(PREFIX, () => app, () => prisma);
  const { http } = world;
  const retryDelay = mailRetry.delayMs;

  beforeAll(async () => {
    mailRetry.delayMs = 0;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(MailSender).useValue(mail).compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
    payments = app.get(OrderPayments);
  });

  afterEach(() => {
    mail.failing = false;
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    mailRetry.delayMs = retryDelay;
    await world.cleanUp();
    await app.close();
  });

  /** A shop owned by a new account (its email and id), `locale` on the account. */
  async function ownedShop(label: string, locale: 'fr' | 'en' | null = null) {
    const owner = await world.reader(`owner-${label}`);
    const shop = await world.shop('Page 237');
    // An owned APPROVED shop carries its review (CHECK Store_owned_approved_reviewed).
    await prisma.store.update({ where: { id: shop.id }, data: { ownerId: owner.id, reviewedAt: new Date(), reviewedById: owner.id } });
    const { email } = await prisma.user.update({ where: { id: owner.id }, data: { locale }, select: { email: true } });
    return { shop, ownerId: owner.id, email };
  }

  /** A pending pickup order of `lines` (copy id, quantity) at `storeId`: its id and ref. */
  async function pendingOrder(label: string, lines: Array<[string, number]>) {
    const reader = await world.reader(label);
    for (const [id, quantity] of lines) await http().put(`/v1/cart/items/${id}`).set('Cookie', reader.cookie).send({ quantity }).expect(200);
    const res = await world.orderPickup(reader.cookie).expect(201);
    return prisma.order.findUniqueOrThrow({ where: { ref: res.body.ref }, select: { id: true, ref: true } });
  }

  /** The new-order emails sent to `email` (the owner's own account emails, such as the sign-up confirmation, aside). */
  const ownerMails = (email: string): MailMessage[] => mail.to(email).filter((m) => /^(Nouvelle commande|New order) /.test(m.subject));

  it('one email, idempotent: ref, titles, mode, total, deadline and the parcel link; a second markPaid sends nothing', async () => {
    const { shop, email } = await ownedShop('once');
    const a = await world.copy(shop.id, 3, 6500, 'Les Impatientes');
    const b = await world.copy(shop.id, 2, 7500, 'Petit Pays');
    const order = await pendingOrder('once', [
      [a.id, 1],
      [b.id, 1],
    ]);
    // 10:00 in Douala (UTC+1): the answer is due 2 h later, 12 h.
    const now = new Date('2026-12-12T09:00:00Z');

    expect(await payments.markPaid(order.id, now)).toMatchObject({ ok: true, status: 'PAID' });
    await vi.waitFor(() => expect(ownerMails(email)).toHaveLength(1));
    // Again, and twice at once on the paid order: still one email.
    await Promise.all([payments.markPaid(order.id, now), payments.markPaid(order.id, now)]);
    await settle();
    expect(ownerMails(email)).toHaveLength(1);

    const [message] = ownerMails(email);
    expect(message!.subject).toBe(`Nouvelle commande ${order.ref} · 2 livres · 14 000 F pour vous`);
    expect(message!.text).toContain(order.ref);
    expect(message!.text).toContain('Les Impatientes');
    expect(message!.text).toContain('Petit Pays');
    expect(message!.text).toContain('Retrait à la boutique');
    expect(message!.text).toContain('Pour vous : 14 000 F');
    // Story 08-03: never what the reader paid (14 000 F of books + 1 820 F of service fee).
    expect(`${message!.subject}\n${message!.text}`).not.toContain('15 820');
    expect(message!.text).toContain('à accepter avant 12 h');
    expect(message!.text).toContain('Voir le colis');
    expect(new URL(message!.link).pathname).toBe(`/fr/seller/orders/${order.ref}`);
  });

  it('two copies of one title in two languages are told apart in the owner’s language (story 15-15, criterion 9)', async () => {
    for (const [locale, plain, named] of [
      ['fr', /Deep Work(?! \()/, 'Deep Work (anglais, ×2)'],
      ['en', /Deep Work(?! \()/, 'Deep Work (French)'],
    ] as const) {
      const { shop, email } = await ownedShop(`language-${locale}`, locale);
      const french = await world.copy(shop.id, 2, 6000, 'Deep Work');
      const english = await world.copy(shop.id, 2, 6500, 'Deep Work', 'en');
      const order = await pendingOrder(`language-${locale}`, [
        [french.id, 1],
        [english.id, 2],
      ]);
      await payments.markPaid(order.id);
      await vi.waitFor(() => expect(ownerMails(email)).toHaveLength(1));
      const [message] = ownerMails(email);
      expect(message!.text).toContain(named);
      // The copy in the owner's own language is named by its title alone (a quantity apart).
      expect(message!.text).toMatch(locale === 'en' ? /Deep Work \(×2\)/ : plain);
    }
  });

  it('two first payments at once (two webhooks): both ok, exactly one email (review 1)', async () => {
    const { shop, email } = await ownedShop('race');
    const a = await world.copy(shop.id, 2, 5000, 'Trois prétendants, un mari');
    const order = await pendingOrder('race', [[a.id, 1]]);

    const results = await Promise.all([payments.markPaid(order.id), payments.markPaid(order.id)]);
    expect(results).toEqual([expect.objectContaining({ ok: true, status: 'PAID' }), expect.objectContaining({ ok: true, status: 'PAID' })]);
    await vi.waitFor(() => expect(ownerMails(email)).toHaveLength(1));
    await settle();
    expect(ownerMails(email)).toHaveLength(1);
  });

  it('the owner’s address and language come from shops: shopContacts gives the locale, nothing for a deleted owner (review 1)', async () => {
    const english = await ownedShop('contact-en', 'en');
    const unset = await ownedShop('contact-unset');
    const gone = await ownedShop('contact-gone', 'en');
    await prisma.user.update({ where: { id: gone.ownerId }, data: { deletedAt: new Date() } });

    const contacts = await shopContacts(prisma, [english.shop.id, unset.shop.id, gone.shop.id]);
    expect(contacts.get(english.shop.id)).toMatchObject({ ownerEmail: english.email, ownerLocale: 'en' });
    expect(contacts.get(unset.shop.id)).toMatchObject({ ownerEmail: unset.email, ownerLocale: null });
    expect(contacts.get(gone.shop.id)).toMatchObject({ ownerEmail: null, ownerLocale: null });
  });

  it('the order cannot be read after the commit: logged as NEW_ORDER_READ_FAILED, no email (review 1)', async () => {
    const { shop, email } = await ownedShop('unread');
    const a = await world.copy(shop.id, 1, 5000, 'Cruel destin');
    const order = await pendingOrder('unread', [[a.id, 1]]);
    const errors = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    // markPaid reads and writes in its transaction (`tx`); only the detached read after it goes through `prisma.order`.
    vi.spyOn(prisma.order, 'findUniqueOrThrow').mockRejectedValueOnce(new Error('connection lost'));

    expect(await payments.markPaid(order.id)).toMatchObject({ ok: true, status: 'PAID' });
    await vi.waitFor(() => expect(errors.mock.calls.filter(([message]) => message === 'New order email not sent: the order could not be read')).toHaveLength(1));
    const [, context] = errors.mock.calls.find(([message]) => message === 'New order email not sent: the order could not be read')!;
    expect(context).toEqual({ orderRef: order.ref, errorCode: 'NEW_ORDER_READ_FAILED' });
    await settle();
    expect(ownerMails(email)).toHaveLength(0);
  });

  it('sender fails: the order is still PAID and the failure is logged, without the address', async () => {
    const { shop, email } = await ownedShop('fails');
    const a = await world.copy(shop.id, 1, 5000, 'Ville cruelle');
    const order = await pendingOrder('fails', [[a.id, 1]]);
    const errors = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    mail.failing = true;

    expect(await payments.markPaid(order.id)).toMatchObject({ ok: true, status: 'PAID' });

    await vi.waitFor(() => expect(errors.mock.calls.filter(([message]) => message === 'New order email not delivered')).toHaveLength(1));
    const [, context] = errors.mock.calls.find(([message]) => message === 'New order email not delivered')!;
    expect(context).toMatchObject({ orderRef: order.ref, errorCode: 'RESEND_INTERNAL_SERVER_ERROR' });
    expect(JSON.stringify(context)).not.toContain(email);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: { status: true } })).status).toBe('PAID');
    expect(ownerMails(email)).toHaveLength(0);
  });

  it('english owner: subject and body in English, link under /en; no locale: French', async () => {
    const { shop, email } = await ownedShop('english', 'en');
    const a = await world.copy(shop.id, 2, 7000, 'Petit Pays');
    const order = await pendingOrder('english', [[a.id, 2]]);

    await payments.markPaid(order.id, new Date('2026-12-12T13:30:00Z'));
    await vi.waitFor(() => expect(ownerMails(email)).toHaveLength(1));

    const [message] = ownerMails(email);
    expect(message!.subject).toBe(`New order ${order.ref} · 2 books · 14,000 F for you`);
    expect(message!.text).toContain('For you: 14,000 F');
    expect(message!.text).not.toContain('15,820');
    expect(message!.text).toContain('Pickup at the shop');
    expect(message!.text).toContain('to accept by 16:30');
    expect(message!.text).toContain('See the parcel');
    expect(new URL(message!.link).pathname).toBe(`/en/seller/orders/${order.ref}`);
  });

  it('the email holds neither the buyer’s phone, name nor address', async () => {
    const { shop, email } = await ownedShop('private');
    const a = await world.copy(shop.id, 1, 4000, 'Mission terminée');
    const order = await pendingOrder('private', [[a.id, 1]]);
    // A delivery's snapshot, as 07-04 writes it: the district may show, nothing else of the buyer.
    await prisma.order.update({
      where: { id: order.id },
      data: {
        mode: 'SELLER_DELIVERY',
        zoneLabel: 'Bastos, Nlongkak',
        district: 'Bastos',
        addressLine: 'Rue 1.234, porte bleue',
        landmark: 'Derrière la pharmacie du Lac',
        recipientName: 'Mireille Etoa',
        recipientPhone: '+237690123456',
      },
    });

    await payments.markPaid(order.id);
    await vi.waitFor(() => expect(ownerMails(email)).toHaveLength(1));

    const [message] = ownerMails(email);
    const all = `${message!.subject}\n${message!.text}\n${message!.html}`;
    expect(all).toContain('Livraison à Bastos');
    for (const secret of ['Rue 1.234', 'porte bleue', 'pharmacie du Lac', 'Mireille', 'Etoa', '690123456', '6 90 12 34 56', '+237']) expect(all).not.toContain(secret);
  });

  it('an order ended before payment, or a shop whose owner account is deleted: no email (the latter logged)', async () => {
    const ended = await ownedShop('ended');
    const a = await world.copy(ended.shop.id, 1, 4000, 'Le Pauvre Christ de Bomba');
    const cancelled = await pendingOrder('ended', [[a.id, 1]]);
    await prisma.order.update({ where: { id: cancelled.id }, data: { status: 'CANCELLED' } });
    expect(await payments.markPaid(cancelled.id)).toEqual({ ok: false, reason: 'CANCELLED' });

    const gone = await ownedShop('gone');
    const b = await world.copy(gone.shop.id, 1, 4000, 'Une vie de boy');
    const order = await pendingOrder('gone', [[b.id, 1]]);
    await prisma.user.update({ where: { id: gone.ownerId }, data: { deletedAt: new Date() } });
    const warnings = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    expect(await payments.markPaid(order.id)).toMatchObject({ ok: true, status: 'PAID' });
    await vi.waitFor(() => expect(warnings.mock.calls.filter(([message]) => message === 'New order email not sent: the shop has no owner to write to')).toHaveLength(1));
    await settle();
    expect(ownerMails(ended.email)).toHaveLength(0);
    expect(ownerMails(gone.email)).toHaveLength(0);
  });
});
