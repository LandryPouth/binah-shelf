import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { eventTiming, metaStatus } from './event-rules.js';
import { type InboundMessage, MetaWebhookHandlers } from './handlers.js';
import { ENVELOPE, INBOUND, MESSAGES_VALUE, STATUS } from './schema.js';

/** What was done with one event, stored on its `WhatsAppEvent` row. */
export type EventOutcome = 'APPLIED' | 'NOT_FORWARD' | 'UNKNOWN' | 'STALE' | 'FUTURE' | 'IGNORED';

/** The `WhatsAppEvent.status` of an inbound message: one row per message id (the replay guard). */
export const INBOUND_STATUS = 'inbound';

/**
 * What one webhook body gave: logged as counts only, and answered to the signed caller (the dev
 * script reads it to tell an applied event from one the webhook ignored).
 */
export interface WebhookTally {
  applied: number;
  duplicates: number;
  /** Recorded but changing nothing: stale, future, unknown message id, not forward, ignored word or text. */
  skipped: number;
  invalid: number;
  /** Changes for another phone number id than ours. */
  foreign: number;
  /**
   * Inbound messages not processed (a transient error, rolled back with their replay row): the
   * webhook answers 503 so Meta sends them again. A « STOP » is a person's instruction, never dropped.
   */
  retry: number;
}

/**
 * What a domain may call on the webhook (`meta-webhook/public`): apply the events that arrived
 * before it stored a message id. Nothing else: an event only enters through the signed route (or
 * the dev player, which never exists in production).
 */
export abstract class MetaWebhookPending {
  abstract applyPending(wamid: string, now?: Date): Promise<void>;
}

/** One status as recorded: Meta's message id, status word, time and first error code. */
interface RawStatus {
  wamid: string;
  status: string;
  at: Date;
  errorCode: number | null;
}

/**
 * Meta's signed webhook (story 03-06, shared since 11-02), once the signature is checked. Only
 * `messages` changes for our phone number id are read: their `statuses` and their inbound
 * `messages`. Each event is processed on its own and recorded once (`WhatsAppEvent`: unique on
 * message id + status + Meta's time for a status, on the message id for an inbound message).
 *
 * A status goes to the domain that sent its message id (`MetaWebhookHandlers.onStatus`: each owner
 * is asked whether it holds the id), when on time; one no owner holds yet stays `UNKNOWN` until the
 * owner stores it and calls `applyPending`. An inbound text goes to every inbound handler. Nothing
 * of the payload is logged: no number, no name, no text, no message id.
 */
@Injectable()
export class MetaWebhookService implements MetaWebhookPending {
  private readonly logger = new Logger(MetaWebhookService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly handlers: MetaWebhookHandlers,
  ) {}

  /** `body` is the parsed JSON of a signed request; never throws for its content. */
  async receive(body: unknown, phoneNumberId: string, now = new Date()): Promise<WebhookTally> {
    const tally: WebhookTally = { applied: 0, duplicates: 0, skipped: 0, invalid: 0, foreign: 0, retry: 0 };
    const envelope = ENVELOPE.safeParse(body);
    if (!envelope.success) {
      tally.invalid++;
      this.logger.warn('WhatsApp webhook body not understood', { errorCode: 'WHATSAPP_WEBHOOK_SHAPE' });
      return tally;
    }
    const count = (outcome: EventOutcome | null) => {
      if (outcome === null) tally.duplicates++;
      else if (outcome === 'APPLIED') tally.applied++;
      else tally.skipped++;
    };
    for (const { changes } of envelope.data.entry)
      for (const change of changes) {
        if (change.field !== 'messages') continue;
        const value = MESSAGES_VALUE.safeParse(change.value);
        if (!value.success) {
          tally.invalid++;
          continue;
        }
        // Another number of the same business account: not ours to read.
        if (value.data.metadata.phone_number_id !== phoneNumberId) {
          tally.foreign++;
          continue;
        }
        for (const raw of value.data.statuses ?? []) {
          const status = STATUS.safeParse(raw);
          if (!status.success) {
            tally.invalid++;
            continue;
          }
          const { id, status: word, timestamp, errors } = status.data;
          const event = { wamid: id, status: word, at: new Date(Number(timestamp) * 1000), errorCode: errors?.[0]?.code ?? null };
          try {
            count(await this.record(event, now));
          } catch (error) {
            tally.invalid++;
            this.logError(error);
          }
        }
        for (const raw of value.data.messages ?? []) {
          const inbound = INBOUND.safeParse(raw);
          if (!inbound.success) {
            tally.invalid++;
            continue;
          }
          try {
            count(await this.receiveInbound(inbound.data, now));
          } catch (error) {
            // Rolled back, replay row included: Meta's retry of this message is processed afresh.
            tally.retry++;
            this.logError(error);
          }
        }
      }
    if (tally.invalid > 0)
      this.logger.warn('WhatsApp webhook entries dropped', { errorCode: 'WHATSAPP_WEBHOOK_ENTRY', count: tally.invalid });
    return tally;
  }

  /**
   * Called once an owner stored `wamid` on its message: applies, in Meta's time order and by the
   * same rules, the events that arrived before (`UNKNOWN`). Never throws: a failure here must
   * not fail the send.
   */
  async applyPending(wamid: string, now = new Date()): Promise<void> {
    try {
      await this.prisma.$transaction(async (tx) => {
        await this.lock(tx, wamid);
        const pending = await tx.whatsAppEvent.findMany({
          where: { wamid, outcome: 'UNKNOWN', status: { not: INBOUND_STATUS } },
          orderBy: { metaTimestamp: 'asc' },
          select: { id: true, status: true, metaTimestamp: true, errorCode: true },
        });
        for (const row of pending) {
          const outcome = await this.outcome(tx, { wamid, status: row.status, at: row.metaTimestamp, errorCode: row.errorCode }, now);
          await tx.whatsAppEvent.update({ where: { id: row.id }, data: { outcome } });
        }
      });
    } catch (error) {
      this.logError(error);
    }
  }

  /**
   * Records the event once, then applies it. `null`: the same event was already recorded (a
   * retry or a replay), nothing changes. Under a lock per message id, shared with
   * `applyPending`, so an event racing the send's own commit is never left `UNKNOWN`.
   */
  private record(event: RawStatus, now: Date): Promise<EventOutcome | null> {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, event.wamid);
      const recorded = await tx.whatsAppEvent.createManyAndReturn({
        data: [{ wamid: event.wamid, status: event.status, metaTimestamp: event.at, errorCode: event.errorCode, outcome: 'IGNORED' }],
        skipDuplicates: true,
        select: { id: true },
      });
      const row = recorded[0];
      if (!row) return null;
      const outcome = await this.outcome(tx, event, now);
      if (outcome !== 'IGNORED') await tx.whatsAppEvent.update({ where: { id: row.id }, data: { outcome } });
      return outcome;
    });
  }

  /** The owner holding the message id applies it; none yet → UNKNOWN (applied by `applyPending`). */
  private async outcome(tx: Prisma.TransactionClient, event: RawStatus, now: Date): Promise<EventOutcome> {
    const word = metaStatus(event.status);
    if (!word) return 'IGNORED';
    const timing = eventTiming(event.at, now);
    if (timing !== 'ON_TIME') return timing;
    for (const owner of this.handlers.statusOwners())
      if (await owner.owns(tx, event.wamid)) return owner.apply(tx, { ...event, status: word }, now);
    return 'UNKNOWN';
  }

  /**
   * An inbound message, recorded once by its id (Meta retries for 36 h), then, when a text,
   * given to every inbound handler in the same transaction; their replies go
   * after the commit. No 24 h window here: a retried « STOP » counts however late it comes (the
   * handlers order words by `at`). Only the outcome and the text's length are kept: no number,
   * no text.
   */
  private async receiveInbound(raw: { from: string; id: string; timestamp: string; type: string; text?: { body: string } }, now: Date) {
    const message: InboundMessage = { fromE164: `+${raw.from}`, text: raw.text?.body ?? '', wamid: raw.id, at: new Date(Number(raw.timestamp) * 1000) };
    // A message from the future (clocks apart by more than the allowed skew) is never kept as a
    // final outcome: a « STOP » must not be lost. Nothing is written; the webhook answers 503 and
    // Meta sends it again, by which time the clocks agree.
    if (eventTiming(message.at, now) === 'FUTURE') throw new InboundFromTheFuture();
    const replies: (() => Promise<void>)[] = [];
    const outcome = await this.prisma.$transaction(async (tx): Promise<EventOutcome | null> => {
      await this.lock(tx, message.wamid);
      const recorded = await tx.whatsAppEvent.createManyAndReturn({
        data: [{ wamid: message.wamid, status: INBOUND_STATUS, metaTimestamp: message.at, outcome: 'IGNORED', textLength: raw.text ? raw.text.body.length : null }],
        skipDuplicates: true,
        select: { id: true },
      });
      const row = recorded[0];
      if (!row) return null;
      let result: EventOutcome = 'IGNORED';
      if (raw.type === 'text' && raw.text)
        for (const handler of this.handlers.inboundHandlers()) {
          const { handled, afterCommit } = await handler(tx, message, now);
          if (handled) result = 'APPLIED';
          if (afterCommit) replies.push(afterCommit);
        }
      if (result !== 'IGNORED') await tx.whatsAppEvent.update({ where: { id: row.id }, data: { outcome: result } });
      return result;
    });
    for (const reply of replies) await reply().catch((error: unknown) => this.logError(error));
    return outcome;
  }

  private async lock(tx: Prisma.TransactionClient, wamid: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`whatsapp-event:${wamid}`}))`;
  }

  private logError(error: unknown): void {
    this.logger.error('WhatsApp event not processed', {
      errorType: error instanceof Error ? error.name : 'unknown',
      code: (error as { code?: unknown } | null)?.code,
    });
  }
}

/** An inbound message stamped beyond the allowed skew: refused for now, so Meta retries it. */
export class InboundFromTheFuture extends Error {
  readonly code = 'WHATSAPP_INBOUND_FUTURE';
  constructor() {
    super('Inbound WhatsApp message from the future');
    this.name = 'InboundFromTheFuture';
  }
}
