import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { type MailMessage, MailSender } from '../src/common/mail/mail-sender.js';
import { DevWhatsAppMessageSender } from '../src/common/phone-messages/dev-whatsapp-message-sender.js';
import { type SentMessage, type WhatsAppLanguage, WhatsAppMessageSender, type WhatsAppMessageTemplate } from '../src/common/phone-messages/whatsapp-message-sender.js';
import { ErrorReporter } from '../src/common/reporting/error-reporter.js';
import { NotificationsService } from '../src/notifications/public/index.js';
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
  private readonly dev = new DevWhatsAppMessageSender({ NODE_ENV: 'test' }, (line) => this.lines.push(line));

  send(phone: string, template: WhatsAppMessageTemplate, language: WhatsAppLanguage, params: readonly string[]): Promise<SentMessage> {
    if (this.failing) return Promise.reject(new Error(`provider down for ${phone} ${params.join(' ')}`));
    return this.dev.send(phone, template, language, params);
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
    reporter.captured = [];
  });

  /** A request of a new reader, answered by a new Yaoundé shop « Page 237 » at `priceXaf`; the notification once settled. */
  async function answered(label: string, setUp: (readerId: string) => Promise<void> = async () => {}, priceXaf = 5500) {
    const reader = await world.reader(label);
    await setUp(reader.id);
    const { body } = await http().post('/v1/requests').set('Cookie', reader.cookie).send({ title: 'Le Monde s’effondre', city: 'YAOUNDE' }).expect(201);
    const page = await world.sellerShop(`page-${label}`, 'Page 237', 'YAOUNDE');
    await http().post(`/v1/seller/requests/${body.id}/answer`).set('Cookie', page.owner.cookie).send({ priceXaf }).expect(201);
    const rows = await eventually(
      () => prisma.notification.findMany({ where: { userId: reader.id } }),
      (found) => found.length > 0 && found.every((n) => n.status !== 'QUEUED'),
    );
    const mine = (await http().get('/v1/requests/mine').set('Cookie', reader.cookie).expect(200)).body.items as Array<{ answers: unknown[] }>;
    return { reader, rows, mine };
  }

  it('answer notifies verified number; skipped without', async () => {
    const verified = await answered('verified', (id) => world.verifiedNumber(id, PHONE));
    expect(verified.rows).toHaveLength(1);
    expect(verified.rows[0]).toMatchObject({ kind: 'REQUEST_ANSWERED', channel: 'WHATSAPP', status: 'SENT', skipReason: null, refType: 'RequestAnswer' });
    expect(verified.rows[0]!.providerMessageId).toMatch(/^wamid\.dev-/);
    expect(verified.rows[0]!.sentAt).toBeInstanceOf(Date);
    expect(sender.lines).toHaveLength(1);
    expect(sender.lines[0]).toMatch(/^\[whatsapp\] \+237 6•• •• •• 12 · request_answered · fr · Page 237 · 5\s500\sF · Le Monde s’effondre\n$/);
    expect(sender.lines.join('')).not.toContain('677123412');

    sender.lines = [];
    const none = await answered('no-number');
    expect(none.rows).toHaveLength(1);
    expect(none.rows[0]).toMatchObject({ status: 'SKIPPED', skipReason: 'NO_VERIFIED_NUMBER', providerMessageId: null, sentAt: null });
    expect(none.mine[0]!.answers).toHaveLength(1);
    expect(sender.lines).toEqual([]);
  });

  it('sender failure keeps the answer', async () => {
    sender.failing = true;
    const failed = await answered('failing', (id) => world.verifiedNumber(id, PHONE));
    expect(failed.rows[0]).toMatchObject({ status: 'FAILED', skipReason: 'PROVIDER_ERROR', sentAt: null });
    expect(failed.mine[0]!.answers).toHaveLength(1);
    // Reported once, as a notification failure; the reporter reduces it to its type (never the number).
    expect(reporter.captured).toHaveLength(1);
    expect(reporter.captured[0]!.context).toMatchObject({ source: 'notification' });
  });

  it('a reader whose account is in English gets the English template', async () => {
    const english = await answered('english', async (id) => {
      await world.verifiedNumber(id, PHONE);
      await prisma.user.update({ where: { id }, data: { locale: 'en' } });
    });
    expect(english.rows[0]).toMatchObject({ status: 'SENT' });
    expect(sender.lines[0]).toMatch(/ · request_answered · en · Page 237 · 5,500\sFCFA · /);
  });

  it('the sweep sends a row left QUEUED for over a minute, once; never one already settled', async () => {
    const notifications = app.get(NotificationsService);
    const { reader, rows } = await answered('sweep', (id) => world.verifiedNumber(id, PHONE));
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
    const { reader, rows } = await answered('race', (id) => world.verifiedNumber(id, PHONE));
    const row = await prisma.notification.create({ data: { userId: reader.id, kind: 'REQUEST_ANSWERED', refType: 'RequestAnswer', refId: rows[0]!.refId } });
    sender.lines = [];
    await Promise.all([notifications.deliver(row.id), notifications.deliver(row.id), notifications.deliver(row.id)]);
    expect(sender.lines).toHaveLength(1);
    expect(await prisma.notification.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ status: 'SENT' });
  });

  it('what it was about is gone before sending: SKIPPED · REF_GONE, nothing sent', async () => {
    const notifications = app.get(NotificationsService);
    const reader = await world.reader('gone');
    await world.verifiedNumber(reader.id, PHONE);
    const row = await prisma.notification.create({ data: { userId: reader.id, kind: 'REQUEST_ANSWERED', refType: 'RequestAnswer', refId: '00000000-0000-4000-8000-000000000000' } });
    await notifications.deliver(row.id);
    expect(await prisma.notification.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ status: 'SKIPPED', skipReason: 'REF_GONE' });
    expect(sender.lines).toEqual([]);
  });
});
