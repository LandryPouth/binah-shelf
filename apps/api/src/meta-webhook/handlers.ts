import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { MetaStatusWord } from './event-rules.js';

/** One delivery status of a message a domain sent, on time and in our words. */
export interface StatusEvent {
  wamid: string;
  status: MetaStatusWord;
  at: Date;
  /** Meta's numeric error code of a `failed` status (a constant, never personal). */
  errorCode: number | null;
}

/** What an owner did with a status: moved its message forward, or left it (not forward). */
export type StatusOutcome = 'APPLIED' | 'NOT_FORWARD';

/**
 * A domain that sends WhatsApp messages and wants their statuses (story 11-02). Each keeps its own
 * message ids: the webhook asks each owner whether it sent `wamid`, in the event's transaction,
 * so no table is shared.
 */
export interface StatusOwner {
  owns(tx: Prisma.TransactionClient, wamid: string): Promise<boolean>;
  apply(tx: Prisma.TransactionClient, event: StatusEvent, now: Date): Promise<StatusOutcome>;
}

/** A text a WhatsApp user sent us. The number and the text are personal: never logged. */
export interface InboundMessage {
  fromE164: string;
  text: string;
  wamid: string;
  at: Date;
}

/** What an inbound handler did, and what to do once its transaction committed (a reply). */
export interface InboundResult {
  handled: boolean;
  afterCommit?: () => Promise<void>;
}

export type InboundHandler = (tx: Prisma.TransactionClient, message: InboundMessage, now: Date) => Promise<InboundResult>;

/**
 * Where domains register what they read from Meta's webhook (`meta-webhook/public`): statuses per
 * owner of message ids, inbound texts per handler. The webhook knows no domain.
 */
@Injectable()
export class MetaWebhookHandlers {
  private readonly owners = new Map<string, { owner: StatusOwner; devIdPrefix: string }>();
  private readonly inbound: InboundHandler[] = [];

  /**
   * Registers `owner` under `name`, with the prefix of the fake ids its dev sender makes. Two owners
   * whose dev prefixes overlap is a programming error: the API refuses to start (a dev status would
   * reach either). Real ids are checked by lookup (`owns`).
   */
  onStatus(name: string, owner: StatusOwner, { devIdPrefix }: { devIdPrefix: string }): void {
    if (this.owners.has(name)) throw new Error(`Meta webhook: status owner ${name} registered twice`);
    for (const [other, { devIdPrefix: taken }] of this.owners)
      if (taken.startsWith(devIdPrefix) || devIdPrefix.startsWith(taken))
        throw new Error(`Meta webhook: status owners ${other} and ${name} share the dev id prefix ${devIdPrefix}`);
    this.owners.set(name, { owner, devIdPrefix });
  }

  onInbound(handler: InboundHandler): void {
    this.inbound.push(handler);
  }

  statusOwners(): StatusOwner[] {
    return [...this.owners.values()].map(({ owner }) => owner);
  }

  inboundHandlers(): readonly InboundHandler[] {
    return this.inbound;
  }
}
