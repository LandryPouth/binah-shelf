import { vi } from 'vitest';
import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { type MailMessage, MailSender } from '../src/common/mail/mail-sender.js';
import { DevWhatsAppMessageSender } from '../src/common/phone-messages/dev-whatsapp-message-sender.js';
import { type SentMessage, type WhatsAppLanguage, WhatsAppMessageSender, type WhatsAppMessageTemplate } from '../src/common/phone-messages/whatsapp-message-sender.js';
import { ErrorReporter } from '../src/common/reporting/error-reporter.js';
import { MAX_ATTEMPTS, NotificationsService } from '../src/notifications/public/index.js';
import { VerifiedPhones } from '../src/phone-verification/public/index.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { eventually, requestWorld } from './fixtures/request-world.js';

const PREFIX = 'notifications-';
const PHONE = '+237677123412';

class SilentMail extends MailSender {
  send(_message: MailMessage): Promise<void> {
    return Promise.resolve();
  }
}

/** The dev sender with its terminal captured, or a provider that throws (holding the number, which must not leak). */
class SwitchableSender extends WhatsAppMessageSender {
  lines: string[] = [];
  failing = false;
  /** A provider this slow (review 11-01 P1): the send outlasts what a delivery used to hold. */
  delayMs = 0;
  /** Called as each send starts, before its delay. */
  onSend: () => void = () => {};
  private readonly dev = new DevWhatsAppMessageSender({ NODE_ENV: 'test' }, (line) => this.lines.push(line));

  async send(phone: string, template: WhatsAppMessageTemplate, language: WhatsAppLanguage, params: readonly string[]): Promise<SentMessage> {
    this.onSend();
    if (this.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    if (this.failing) throw new Error(`provider down for ${phone} ${params.join(' ')}`);
    return this.dev.send(phone, template, language, params);
  }

  sendText(phone: string, text: string, language: WhatsAppLanguage): Promise<SentMessage> {
    return this.dev.sendText(phone, text, language);
  }
}

class CapturingReporter extends ErrorReporter {
  captured: Array<{ error: unknown; context: unknown }> = [];
  capture(error: unknown, context: unknown): void {
    this.captured.push({ error, context });
  }
}

describe('notifications (story 11-01): a shop’s answer reaches the reader on WhatsApp, through the outbox', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const sender = new SwitchableSender();
  const reporter = new CapturingReporter();
  const world = requestWorld(PREFIX, () => app, () => prisma);
  const http = () => world.http();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MailSender)
      .useValue(new SilentMail())
      .overrideProvider(WhatsAppMessageSender)
      .useValue(sender)
      .overrideProvider(ErrorReporter)
      .useValue(reporter)
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await world.cleanUp();
    await app.close();
  });

  beforeEach(() => {
    sender.lines = [];
    sender.failing = false;
    sender.delayMs = 0;
    sender.onSend = () => {};
    reporter.captured = [];
  });

  /** A request of a new reader, answered by a new Yaoundé shop « Page 237 » at `priceXaf`; the notification once settled. */
  async function answered(label: string, setUp: (readerId: string) => Promise<void> = async () => {}, priceXaf = 5500) {
    const reader = await world.reader(label);
    await setUp(reader.id);
    const { body } = await http().post('/v1/requests').set('Cookie', reader.cookie).send({ title: 'Le Monde s’effondre', city: 'YAOUNDE' }).expect(201);
    const page = await world.sellerShop(`page-${label}`, 'Page 237', 'YAOUNDE');
    // An answer of before 11-09 and its queued REQUEST_ANSWERED: the outbox is the same for every kind.
    await world.legacyAnswer(page.shop.id, body.id, { priceXaf });
    const rows = await eventually(
      () => prisma.notification.findMany({ where: { userId: reader.id } }),
      (found) => found.length > 0 && found.every((n) => n.status !== 'QUEUED' && n.status !== 'SENDING'),
    );
    const mine = (await http().get('/v1/requests/mine').set('Cookie', reader.cookie).expect(200)).body.items as Array<{ answers: unknown[] }>;
    return { reader, rows, mine };
  }

  it('answer notifies the verified number the reader said yes for; skipped without', async () => {
    const verified = await answered('verified', (id) => world.consentedNumber(id, PHONE));
    expect(verified.rows).toHaveLength(1);
    expect(verified.rows[0]).toMatchObject({ kind: 'REQUEST_ANSWERED', channel: 'WHATSAPP', status: 'SENT', skipReason: null, refType: 'RequestAnswer' });
    expect(verified.rows[0]!.providerMessageId).toMatch(/^wamid\.dev-/);
    expect(verified.rows[0]!.sentAt).toBeInstanceOf(Date);
    expect(sender.lines).toHaveLength(1);
    expect(sender.lines[0]).toMatch(/^\[whatsapp\] \+237 6•• •• •• 12 · request_answered · fr · Page 237 · 5\s500\sF · Le Monde s’effondre · Neuf · En rayon\n$/);
    expect(sender.lines.join('')).not.toContain('677123412');

    sender.lines = [];
    const none = await answered('no-number');
    expect(none.rows).toHaveLength(1);
    // No number, so no consent (story 11-03): nothing is sent without a yes.
    expect(none.rows[0]).toMatchObject({ status: 'SKIPPED', skipReason: 'NO_CONSENT', providerMessageId: null, sentAt: null });
    expect(none.mine[0]!.answers).toHaveLength(1);
    expect(sender.lines).toEqual([]);
  });

  it('sender failure keeps the answer', async () => {
    sender.failing = true;
    const failed = await answered('failing', (id) => world.consentedNumber(id, PHONE));
    expect(failed.rows[0]).toMatchObject({ status: 'FAILED', skipReason: 'PROVIDER_ERROR', sentAt: null });
    expect(failed.mine[0]!.answers).toHaveLength(1);
    // Reported once, as a notification failure; the reporter reduces it to its type (never the number).
    expect(reporter.captured).toHaveLength(1);
    expect(reporter.captured[0]!.context).toMatchObject({ source: 'notification' });
  });

  it('a reader whose account is in English gets the English template', async () => {
    const english = await answered('english', async (id) => {
      await world.consentedNumber(id, PHONE);
      await prisma.user.update({ where: { id }, data: { locale: 'en' } });
    });
    expect(english.rows[0]).toMatchObject({ status: 'SENT' });
    expect(sender.lines[0]).toMatch(/ · request_answered · en · Page 237 · 5,500\sFCFA · Le Monde s’effondre · New · In the shop\n$/);
  });

  it('the sweep sends a row left QUEUED for over a minute, once; never one already settled', async () => {
    const notifications = app.get(NotificationsService);
    const { reader, rows } = await answered('sweep', (id) => world.consentedNumber(id, PHONE));
    const settled = rows[0]!;
    // As if the API had stopped between the commit and the send.
    const old = new Date(Date.now() - 2 * 60_000);
    const left = await prisma.notification.create({ data: { userId: reader.id, kind: 'REQUEST_ANSWERED', refType: 'RequestAnswer', refId: settled.refId, createdAt: old } });
    const fresh = await prisma.notification.create({ data: { userId: reader.id, kind: 'REQUEST_ANSWERED', refType: 'RequestAnswer', refId: settled.refId } });
    sender.lines = [];
    await notifications.sweep();
    expect(await prisma.notification.findUniqueOrThrow({ where: { id: left.id } })).toMatchObject({ status: 'SENT' });
    // Under a minute old: its own sender after the commit is still due, the sweep leaves it.
    expect(await prisma.notification.findUniqueOrThrow({ where: { id: fresh.id } })).toMatchObject({ status: 'QUEUED' });
    expect(sender.lines).toHaveLength(1);
    // Delivered again, concurrently: still sent once.
    await Promise.all([notifications.deliver(left.id), notifications.deliver(left.id), notifications.deliver(settled.id)]);
    expect(sender.lines).toHaveLength(1);
    await notifications.deliver(fresh.id);
    expect(sender.lines).toHaveLength(2);
  });

  it('two deliveries of one QUEUED row at the same instant send it once', async () => {
    const notifications = app.get(NotificationsService);
    const { reader, rows } = await answered('race', (id) => world.consentedNumber(id, PHONE));
    const row = await prisma.notification.create({ data: { userId: reader.id, kind: 'REQUEST_ANSWERED', refType: 'RequestAnswer', refId: rows[0]!.refId } });
    sender.lines = [];
    await Promise.all([notifications.deliver(row.id), notifications.deliver(row.id), notifications.deliver(row.id)]);
    expect(sender.lines).toHaveLength(1);
    expect(await prisma.notification.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ status: 'SENT' });
  });

  it('what it was about is gone before sending: SKIPPED · REF_GONE, nothing sent', async () => {
    const notifications = app.get(NotificationsService);
    const reader = await world.reader('gone');
    await world.consentedNumber(reader.id, PHONE);
    const row = await prisma.notification.create({ data: { userId: reader.id, kind: 'REQUEST_ANSWERED', refType: 'RequestAnswer', refId: '00000000-0000-4000-8000-000000000000' } });
    await notifications.deliver(row.id);
    expect(await prisma.notification.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ status: 'SKIPPED', skipReason: 'REF_GONE' });
    expect(sender.lines).toEqual([]);
  });

  /** A QUEUED row about the answer `refId`, for `userId` (as if its sender after the commit never ran). */
  const queued = (userId: string, refId: string, data: { createdAt?: Date } = {}) =>
    prisma.notification.create({ data: { userId, kind: 'REQUEST_ANSWERED', refType: 'RequestAnswer', refId, ...data } });

  it('a burst of slow sends, more than the connection pool: each row sent once, none left QUEUED (review 11-01 P1)', async () => {
    const notifications = app.get(NotificationsService);
    const { reader, rows } = await answered('burst', (id) => world.consentedNumber(id, PHONE));
    const burst = await Promise.all(Array.from({ length: 14 }, () => queued(reader.id, rows[0]!.refId)));
    sender.lines = [];
    sender.delayMs = 400;
    // Every delivery at once, twice over: a delivery holds no connection while it sends.
    await Promise.all([...burst, ...burst].map(({ id }) => notifications.deliver(id)));
    expect(sender.lines).toHaveLength(burst.length);
    const settled = await prisma.notification.findMany({ where: { id: { in: burst.map(({ id }) => id) } } });
    expect(settled.every((n) => n.status === 'SENT' && n.attempts === 1)).toBe(true);
  }, 20_000);

  it('a delivery or a sweep arriving while a slow send is under way never sends it again (review 11-01 P1)', async () => {
    const notifications = app.get(NotificationsService);
    const { reader, rows } = await answered('slow', (id) => world.consentedNumber(id, PHONE));
    const row = await queued(reader.id, rows[0]!.refId, { createdAt: new Date(Date.now() - 2 * 60_000) });
    sender.lines = [];
    sender.delayMs = 600;
    let started!: () => void;
    const sending = new Promise<void>((resolve) => (started = resolve));
    sender.onSend = () => started();
    const first = notifications.deliver(row.id);
    await sending;
    expect(await prisma.notification.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ status: 'SENDING', attempts: 1 });
    // Another delivery, and the sweep five minutes on (past any old transaction timeout, inside the claim's grace).
    await Promise.all([notifications.deliver(row.id), notifications.sweep(new Date(Date.now() + 5 * 60_000))]);
    await first;
    expect(sender.lines).toHaveLength(1);
    expect(await prisma.notification.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ status: 'SENT', attempts: 1 });
  });

  it('a claim its sender left behind (a crash) is taken again by the sweep after ten minutes, not before', async () => {
    const notifications = app.get(NotificationsService);
    const { reader, rows } = await answered('stuck', (id) => world.consentedNumber(id, PHONE));
    const claimedAt = new Date(Date.now() - 2 * 60_000);
    const stuck = await prisma.notification.create({
      data: { userId: reader.id, kind: 'REQUEST_ANSWERED', refType: 'RequestAnswer', refId: rows[0]!.refId, status: 'SENDING', claimedAt, attempts: 1, createdAt: claimedAt },
    });
    sender.lines = [];
    await notifications.sweep();
    expect(await prisma.notification.findUniqueOrThrow({ where: { id: stuck.id } })).toMatchObject({ status: 'SENDING' });
    expect(sender.lines).toEqual([]);
    await notifications.sweep(new Date(Date.now() + 10 * 60_000));
    expect(await prisma.notification.findUniqueOrThrow({ where: { id: stuck.id } })).toMatchObject({ status: 'SENT', attempts: 2 });
    expect(sender.lines).toHaveLength(1);
  });

  it('a row whose sending keeps throwing goes back to QUEUED, then ends FAILED · TOO_MANY_ATTEMPTS', async () => {
    const notifications = app.get(NotificationsService);
    const phones = app.get(VerifiedPhones);
    const reader = await world.reader('throwing');
    await world.consentedNumber(reader.id, PHONE);
    const row = await queued(reader.id, '00000000-0000-4000-8000-000000000000');
    const spy = vi.spyOn(phones, 'holdingSince').mockRejectedValue(new Error('database gone'));
    try {
      for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt += 1) {
        await notifications.deliver(row.id);
        expect(await prisma.notification.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ status: 'QUEUED', attempts: attempt, claimedAt: null });
      }
      await notifications.deliver(row.id);
    } finally {
      spy.mockRestore();
    }
    expect(await prisma.notification.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ status: 'FAILED', skipReason: 'TOO_MANY_ATTEMPTS', attempts: MAX_ATTEMPTS });
    expect(sender.lines).toEqual([]);
  });

  it('a number another account verified since (recycled or shared) gets nothing: SKIPPED · NO_VERIFIED_NUMBER', async () => {
    const recycled = await answered('recycled', async (id) => {
      await world.consentedNumber(id, PHONE);
      const other = await world.reader('recycled-new-owner');
      await new Promise((resolve) => setTimeout(resolve, 5));
      await world.verifiedNumber(other.id, PHONE);
    });
    expect(recycled.rows[0]).toMatchObject({ status: 'SKIPPED', skipReason: 'NO_VERIFIED_NUMBER' });
    expect(sender.lines).toEqual([]);
  });

  it('a shop no longer approved between its answer and the send is not named: SKIPPED · REF_GONE', async () => {
    const notifications = app.get(NotificationsService);
    const { reader, rows } = await answered('suspended', (id) => world.consentedNumber(id, PHONE));
    const answer = await prisma.requestAnswer.findUniqueOrThrow({ where: { id: rows[0]!.refId }, select: { storeId: true } });
    await prisma.store.update({ where: { id: answer.storeId }, data: { status: 'CHANGES_REQUESTED' } });
    const row = await queued(reader.id, rows[0]!.refId);
    sender.lines = [];
    await notifications.deliver(row.id);
    expect(await prisma.notification.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ status: 'SKIPPED', skipReason: 'REF_GONE' });
    expect(sender.lines).toEqual([]);
  });

  it('a request the owner hid between the answer and the send is not spoken of: SKIPPED · REF_GONE (11-04)', async () => {
    const notifications = app.get(NotificationsService);
    const { reader, rows } = await answered('hidden', (id) => world.consentedNumber(id, PHONE));
    const answer = await prisma.requestAnswer.findUniqueOrThrow({ where: { id: rows[0]!.refId }, select: { requestId: true } });
    await prisma.bookRequest.update({ where: { id: answer.requestId }, data: { hiddenAt: new Date() } });
    const row = await queued(reader.id, rows[0]!.refId);
    sender.lines = [];
    await notifications.deliver(row.id);
    expect(await prisma.notification.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ status: 'SKIPPED', skipReason: 'REF_GONE' });
    expect(sender.lines).toEqual([]);
  });

  it('a send whose settle fails once is still recorded SENT, and never sent again (review 11-01 round 2)', async () => {
    const notifications = app.get(NotificationsService);
    const { reader, rows } = await answered('settle-fails', (id) => world.consentedNumber(id, PHONE));
    const row = await queued(reader.id, rows[0]!.refId);
    sender.lines = [];
    const spy = vi.spyOn(prisma.notification, 'updateMany').mockRejectedValueOnce(new Error('connection lost'));
    try {
      await notifications.deliver(row.id);
    } finally {
      spy.mockRestore();
    }
    expect(sender.lines).toHaveLength(1);
    expect(await prisma.notification.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ status: 'SENT' });
    await notifications.sweep(new Date(Date.now() + 11 * 60_000));
    expect(sender.lines).toHaveLength(1);
  });

  it('a stale claim already at the last attempt is not taken again: FAILED · TOO_MANY_ATTEMPTS, nothing sent', async () => {
    const notifications = app.get(NotificationsService);
    const { reader, rows } = await answered('stale-last', (id) => world.consentedNumber(id, PHONE));
    const claimedAt = new Date(Date.now() - 2 * 60_000);
    const stuck = await prisma.notification.create({
      data: { userId: reader.id, kind: 'REQUEST_ANSWERED', refType: 'RequestAnswer', refId: rows[0]!.refId, status: 'SENDING', claimedAt, attempts: MAX_ATTEMPTS, createdAt: claimedAt },
    });
    sender.lines = [];
    await notifications.sweep(new Date(Date.now() + 10 * 60_000));
    expect(await prisma.notification.findUniqueOrThrow({ where: { id: stuck.id } })).toMatchObject({ status: 'FAILED', skipReason: 'TOO_MANY_ATTEMPTS', attempts: MAX_ATTEMPTS });
    expect(sender.lines).toEqual([]);
  });

  it('a provider error is logged without the message parameters', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn');
    try {
      sender.failing = true;
      await answered('log-quiet', (id) => world.consentedNumber(id, PHONE));
      const logged = warn.mock.calls.map((call) => String(call[0])).join('\n');
      expect(logged).toContain('request_answered');
      expect(logged).not.toContain('Page 237');
      expect(logged).not.toContain('Le Monde');
      expect(logged).not.toContain('677123412');
    } finally {
      warn.mockRestore();
    }
  });

  it('a delivery starting while the reader’s account is being deleted waits for it, then sends nothing (review 11-01 round 2)', async () => {
    const notifications = app.get(NotificationsService);
    const { reader, rows } = await answered('deleting', (id) => world.consentedNumber(id, PHONE));
    const row = await queued(reader.id, rows[0]!.refId);
    sender.lines = [];
    let delivering!: Promise<void>;
    await prisma.$transaction(
      async (tx) => {
        // The deletion's first step: the account row, locked until the deletion commits.
        await tx.user.update({ where: { id: reader.id }, data: { deletedAt: new Date(), name: 'Compte supprimé' } });
        delivering = notifications.deliver(row.id);
        await world.lockWaitOrTimeout(1_500);
        // Its hooks, later in the same transaction.
        await tx.phoneVerification.deleteMany({ where: { userId: reader.id } });
        await tx.notification.deleteMany({ where: { userId: reader.id } });
      },
      { timeout: 10_000 },
    );
    await delivering;
    expect(sender.lines).toEqual([]);
  });
});
