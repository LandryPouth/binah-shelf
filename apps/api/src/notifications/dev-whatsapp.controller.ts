import { BadRequestException, Body, Controller, Get, HttpCode, HttpStatus, NotFoundException, Post } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { z } from 'zod';
import { devOutbox } from '../common/phone-messages/dev-outbox.js';
import { WhatsAppMessageSender } from '../common/phone-messages/whatsapp-message-sender.js';
import { MetaWebhookDevPlayer } from '../meta-webhook/public/index.js';
import { VerifiedPhones } from '../phone-verification/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** One simulated message as the dev page shows it: the number masked, its last known status. */
export interface DevOutboxMessage {
  wamid: string;
  phoneMasked: string;
  template: string;
  language: string;
  params: readonly string[];
  at: string;
  status: string;
}

/** The dev outbox's template name of epic 03's verification codes. */
const CODE_TEMPLATE = 'code';

const PLAY = z.discriminatedUnion('kind', [
  z.object({ kind: z.enum(['delivered', 'read', 'failed']), wamid: z.string().min(1).max(128) }),
  // A reply to one of the outbox's messages, from its number: the page never sends a number itself.
  z.object({ kind: z.literal('inbound'), wamid: z.string().min(1).max(128), text: z.string().trim().min(1).max(500) }),
]);

/**
 * The simulated WhatsApp outbox of development (story 11-02): what the dev senders would have sent,
 * with the status Meta's (played) webhook gave each, and a way to play a status or a reply through
 * the real signed webhook path. Development and tests only, and only while the message sender in
 * use is the simulated one (a played « STOP » is confirmed through it): anywhere else every route
 * is a 404. A verification code is shown masked: the dev terminal prints it, the page never does.
 * Out of the OpenAPI document, like the webhook.
 */
@ApiExcludeController()
@Controller('dev/whatsapp')
export class DevWhatsAppController {
  constructor(
    private readonly player: MetaWebhookDevPlayer,
    private readonly prisma: PrismaService,
    private readonly phones: VerifiedPhones,
    private readonly sender: WhatsAppMessageSender,
  ) {}

  @Get()
  async outbox(): Promise<{ messages: DevOutboxMessage[] }> {
    this.guard();
    const entries = devOutbox.list();
    const wamids = entries.map((entry) => entry.wamid);
    const [notifications, codes] = await Promise.all([
      this.prisma.notification.findMany({ where: { providerMessageId: { in: wamids } }, select: { providerMessageId: true, status: true } }),
      this.phones.codeStatuses(wamids),
    ]);
    const status = new Map<string, string>(codes);
    for (const row of notifications) if (row.providerMessageId) status.set(row.providerMessageId, row.status);
    return {
      messages: entries.map(({ wamid, phoneMasked, template, language, params, at }) => ({
        wamid,
        phoneMasked,
        template,
        language,
        params: template === CODE_TEMPLATE ? params.map(() => '••••••') : params,
        at: at.toISOString(),
        status: status.get(wamid) ?? 'SENT',
      })),
    };
  }

  @Post('events')
  @HttpCode(HttpStatus.OK)
  async play(@Body() body: unknown): Promise<{ applied: number; skipped: number; duplicates: number }> {
    this.guard();
    const parsed = PLAY.safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    const entry = devOutbox.find(parsed.data.wamid);
    if (!entry) throw new NotFoundException();
    const event = parsed.data;
    const { applied, skipped, duplicates } = await this.player.play(
      event.kind === 'inbound' ? { kind: 'inbound', fromE164: entry.phoneE164, text: event.text } : { kind: event.kind, wamid: entry.wamid },
    );
    return { applied, skipped, duplicates };
  }

  private guard(): void {
    if (!this.player.available() || !this.sender.simulated) throw new NotFoundException();
  }
}
