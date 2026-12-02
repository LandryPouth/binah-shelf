import { Injectable, Logger } from '@nestjs/common';
import { deliveryErrorFor } from '../../common/phone-messages/whatsapp-errors.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { eventTiming, metaStatus, previousStatusesFor } from './delivery-rules.js';
import { ENVELOPE, MESSAGES_VALUE, type MetaStatus, STATUS } from './schema.js';

/** What was done with one status event, stored on its `WhatsAppEvent` row. */
export type EventOutcome = 'APPLIED' | 'NOT_FORWARD' | 'UNKNOWN' | 'STALE' | 'FUTURE' | 'IGNORED';

/** What one webhook body gave, for the logs (counts and constants only) and the tests. */
export interface WebhookTally {
  applied: number;
  duplicates: number;
  skipped: number;
  invalid: number;
}

/**
 * The statuses of Meta's signed webhook (story 03-06), once the signature is checked. Only
 * `messages` changes for our phone number id are read, and in them only `statuses`; user
 * messages and every other field are dropped (epic 11). Each status is processed on its own:
 * recorded once (`WhatsAppEvent`, unique on message id + status + Meta's time), then applied
 * to the code with that message id only when on time and forward. Nothing of the payload is
 * logged: no number, no name, no text, no message id.
 */
@Injectable()
export class WhatsAppWebhookService {
  private readonly logger = new Logger(WhatsAppWebhookService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** `body` is the parsed JSON of a signed request; never throws for its content. */
  async receive(body: unknown, phoneNumberId: string, now = new Date()): Promise<WebhookTally> {
    const tally: WebhookTally = { applied: 0, duplicates: 0, skipped: 0, invalid: 0 };
    const envelope = ENVELOPE.safeParse(body);
    if (!envelope.success) {
      tally.invalid++;
      this.logger.warn('WhatsApp webhook body not understood', { errorCode: 'WHATSAPP_WEBHOOK_SHAPE' });
      return tally;
    }
    for (const { changes } of envelope.data.entry)
      for (const change of changes) {
        if (change.field !== 'messages') continue;
        const value = MESSAGES_VALUE.safeParse(change.value);
        if (!value.success) {
          tally.invalid++;
          continue;
        }
        // Another number of the same business account: not ours to read.
        if (value.data.metadata.phone_number_id !== phoneNumberId) continue;
        for (const raw of value.data.statuses ?? []) {
          const status = STATUS.safeParse(raw);
          if (!status.success) {
            tally.invalid++;
            continue;
          }
          try {
            const outcome = await this.applyStatus(status.data, now);
            if (outcome === null) tally.duplicates++;
            else if (outcome === 'APPLIED') tally.applied++;
            else tally.skipped++;
          } catch (error) {
            tally.invalid++;
            this.logger.error('WhatsApp status not processed', {
              errorType: error instanceof Error ? error.name : 'unknown',
              code: (error as { code?: unknown } | null)?.code,
            });
          }
        }
      }
    if (tally.invalid > 0)
      this.logger.warn('WhatsApp webhook entries dropped', { errorCode: 'WHATSAPP_WEBHOOK_ENTRY', count: tally.invalid });
    return tally;
  }

  /**
   * Records the event once, then applies it. `null`: the same event was already recorded
   * (a retry or a replay), nothing changes. The conditional update is the forward-only rule
   * in the database, so two events racing for one code never move it back.
   */
  private applyStatus(event: MetaStatus, now: Date): Promise<EventOutcome | null> {
    const at = new Date(Number(event.timestamp) * 1000);
    return this.prisma.$transaction(async (tx) => {
      const recorded = await tx.whatsAppEvent.createManyAndReturn({
        data: [{ wamid: event.id, status: event.status, metaTimestamp: at, outcome: 'IGNORED' }],
        skipDuplicates: true,
        select: { id: true },
      });
      const row = recorded[0];
      if (!row) return null;

      const outcome = await this.outcome(tx, event, at, now);
      if (outcome !== 'IGNORED') await tx.whatsAppEvent.update({ where: { id: row.id }, data: { outcome } });
      return outcome;
    });
  }

  private async outcome(
    tx: Prisma.TransactionClient,
    event: MetaStatus,
    at: Date,
    now: Date,
  ): Promise<EventOutcome> {
    const target = metaStatus(event.status);
    if (!target) return 'IGNORED';
    const timing = eventTiming(at, now);
    if (timing !== 'ON_TIME') return timing;
    const failed = target === 'FAILED';
    const { count } = await tx.phoneVerification.updateMany({
      where: { providerMessageId: event.id, deliveryStatus: { in: previousStatusesFor(target) } },
      data: {
        deliveryStatus: target,
        deliveryError: failed ? deliveryErrorFor(event.errors?.[0]?.code) : null,
        deliveryUpdatedAt: now,
      },
    });
    if (count === 1) return 'APPLIED';
    const known = await tx.phoneVerification.count({ where: { providerMessageId: event.id } });
    return known > 0 ? 'NOT_FORWARD' : 'UNKNOWN';
  }
}
