import { Injectable, Logger } from '@nestjs/common';
import { WhatsAppMessageSender, type WhatsAppLanguage, type WhatsAppMessageTemplate } from '../common/phone-messages/whatsapp-message-sender.js';
import { ErrorReporter } from '../common/reporting/error-reporter.js';
import { Prisma } from '../generated/prisma/client.js';
import type { NotificationKind, NotificationPreferenceKind, NotificationSkipReason } from '../generated/prisma/enums.js';
import { MetaWebhookPending } from '../meta-webhook/public/index.js';
import { VerifiedPhones } from '../phone-verification/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** The Meta template of each kind (one template name per kind, in each language). */
const TEMPLATE_OF: Readonly<Record<NotificationKind, WhatsAppMessageTemplate>> = {
  REQUEST_ANSWERED: 'request_answered',
  REQUEST_FOUND: 'request_found',
  SHELF_PRICE_DROP: 'shelf_price_drop',
  SHELF_BACK_IN_STOCK: 'shelf_back_in_stock',
  ORDER_ACCEPTED: 'order_accepted',
  ORDER_READY: 'order_ready',
  ORDER_HANDED_OVER: 'order_handed_over',
  DISPUTE_OPENED: 'dispute_opened',
  DISPUTE_ANSWERED: 'dispute_answered',
  DISPUTE_DECIDED: 'dispute_decided',
  PAYOUT_NUMBER_CHANGING: 'payout_number_changing',
  PAYOUT_SENT: 'payout_sent',
  PAYOUT_NUMBER_REFUSED: 'payout_number_refused',
  REFUND_SENT: 'refund_sent',
};

/**
 * The switch of « Ce qu'on vous envoie » each kind obeys (story 11-03): the reader turns a kind of
 * message off there, never a template. Several kinds may share one switch: a found request is news
 * about a request, so it follows « Réponses à mes demandes » (story 11-04 spec).
 */
export const PREFERENCE_KIND_OF: Readonly<Record<NotificationKind, NotificationPreferenceKind | null>> = {
  REQUEST_ANSWERED: 'REQUEST_ANSWERED',
  REQUEST_FOUND: 'REQUEST_ANSWERED',
  SHELF_PRICE_DROP: 'SHELF_PRICE_DROP',
  SHELF_BACK_IN_STOCK: 'SHELF_BACK_IN_STOCK',
  // Story 09-02: every step of an order follows « Suivi de commande sur WhatsApp ».
  ORDER_ACCEPTED: 'ORDER_TRACKING',
  ORDER_READY: 'ORDER_TRACKING',
  ORDER_HANDED_OVER: 'ORDER_TRACKING',
  // Story 09-04: a dispute is news about an order, for the shop as for the reader.
  DISPUTE_OPENED: 'ORDER_TRACKING',
  DISPUTE_ANSWERED: 'ORDER_TRACKING',
  // Story 09-05: the owner's decision, to both parties.
  DISPUTE_DECIDED: 'ORDER_TRACKING',
  // Story 08-07: the money of an order sent back.
  REFUND_SENT: 'ORDER_TRACKING',
  // Story 08-05: a security notice, no switch turns it off (see `addressTo`).
  PAYOUT_NUMBER_CHANGING: null,
  // Story 08-06: the money of a shop's orders.
  PAYOUT_SENT: 'ORDER_TRACKING',
  PAYOUT_NUMBER_REFUSED: 'ORDER_TRACKING',
};

/** A row sent by the sweep: older than this and still QUEUED (its sender after the commit never ran). */
export const QUEUED_GRACE_MS = 60_000;
/**
 * A row claimed (SENDING) longer ago than this is taken again by the sweep: its sender stopped
 * between the claim and the settle (a crash). Far above Meta's own 10 s timeout, so a send still
 * under way is never taken twice; a crash in that window may send twice (at least once, accepted).
 */
export const SENDING_GRACE_MS = 10 * 60_000;
/** The most rows one sweep sends: the next minute takes the rest. */
export const SWEEP_BATCH = 50;
/** The most claims of one row: a row whose sending keeps throwing ends FAILED · TOO_MANY_ATTEMPTS. */
export const MAX_ATTEMPTS = 5;
/**
 * The pauses between the tries at recording an outcome (the last entry is not waited). A database
 * away for longer than their sum leaves a sent row claimed: the sweep takes it again ten minutes
 * on, the one case where a message may go twice (recorded in plan.md Decisions).
 */
const SETTLE_PAUSES_MS = [200, 1_000, 5_000, 0];

/** `at` as the UTC wall-clock time a `TIMESTAMP(3)` column holds (Prisma writes them in UTC). */
const utc = (at: Date) => Prisma.sql`(${at.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;

/** What a notification is about, as the domain that asks for it names it. */
export type NotificationRef = { type: string; id: string };

/** `at`: when it was asked for, on the caller's clock (a sweep's run time); now by default. */
export type NotifyInput = { userId: string; kind: NotificationKind; ref: NotificationRef; at?: Date };

/**
 * The template's parameters, rebuilt from the ref in the recipient's language by the domain that
 * registered the kind; null when what it was about is gone.
 */
export type NotificationRenderer = (refId: string, language: WhatsAppLanguage, userId: string) => Promise<string[] | null>;

/** A row written in the caller's transaction: `deliver()` it once that transaction committed. */
export type QueuedNotification = { id: string; deliver: () => Promise<void> };

type Outcome =
  | { status: 'SENT'; providerMessageId: string | null }
  | { status: 'SKIPPED'; skipReason: Exclude<NotificationSkipReason, 'PROVIDER_ERROR'> }
  | { status: 'FAILED'; skipReason: 'PROVIDER_ERROR' };

type Claimed = { userId: string; kind: NotificationKind; refId: string; attempts: number; claimedAt: Date };

/**
 * The outbox (story 11-01). A domain writes a row in its own transaction (`notify`), then
 * delivers it after the commit; a crash in between leaves it QUEUED, and the sweep sends it a
 * minute later. A row is sent once: its delivery first claims it (`QUEUED → SENDING`, one
 * conditional update, review 11-01 P1), then reads and sends outside any transaction, and settles
 * only the claim it made (`SENDING` with its own `claimedAt`). No connection is held during the
 * send, and no timeout can roll back a claim while its send goes on. Nothing here ever throws back at
 * the caller: a failed send is a FAILED row and a report without the number or the parameters.
 * Domains call this module, never the reverse: what a message says comes from the renderer the
 * domain registered for its kind.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly renderers = new Map<NotificationKind, NotificationRenderer>();
  private readonly addresses = new Map<NotificationKind, (refId: string) => Promise<string | null>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly sender: WhatsAppMessageSender,
    private readonly phones: VerifiedPhones,
    private readonly reporter: ErrorReporter,
    private readonly webhook: MetaWebhookPending,
  ) {}

  /** Called once by the domain that owns `kind`, at module init. */
  render(kind: NotificationKind, renderer: NotificationRenderer): void {
    this.renderers.set(kind, renderer);
  }

  /**
   * For a security notice only (story 08-05): the number it goes to is the one its domain names
   * (E.164, or null: skipped), not the account's consented number, and no switch turns it off.
   * A « STOP » of that number still does.
   */
  addressTo(kind: NotificationKind, address: (refId: string) => Promise<string | null>): void {
    this.addresses.set(kind, address);
  }

  /** Writes the QUEUED row in `tx`; the caller delivers it once `tx` committed. */
  async notify(tx: Prisma.TransactionClient, { userId, kind, ref, at }: NotifyInput): Promise<QueuedNotification> {
    const { id } = await tx.notification.create({ data: { userId, kind, refType: ref.type, refId: ref.id, createdAt: at }, select: { id: true } });
    return { id, deliver: () => this.deliver(id) };
  }

  /**
   * When `userId` was last asked a `kind` message that may reach them (queued, sent, or failed at
   * the provider), on `tx`; null if never. A SKIPPED row (no consent, switch off, « STOP »…) does
   * not count: it told no one. For a domain's own rate limit (story 11-06), whatever became of
   * the rows its subject was about. With `ref`, only the rows about that subject (story 09-04: one
   * dispute's messages, not every dispute's of the user).
   */
  async lastAskedAt(tx: Prisma.TransactionClient, userId: string, kind: NotificationKind, ref?: NotificationRef): Promise<Date | null> {
    const last = await tx.notification.findFirst({
      where: { userId, kind, status: { not: 'SKIPPED' }, ...(ref ? { refType: ref.type, refId: ref.id } : {}) },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    return last?.createdAt ?? null;
  }

  /** Sends a QUEUED row once and records what became of it. Never throws. */
  async deliver(id: string, now = new Date()): Promise<void> {
    let claimed: Claimed | undefined;
    let outcome: Outcome;
    try {
      claimed = await this.claim(id, now);
      if (!claimed) return;
      outcome = await this.attempt(claimed);
    } catch (error) {
      this.logger.error(`Notification ${id} not delivered: ${error instanceof Error ? error.name : 'unknown error'}`);
      if (claimed) await this.release(id, claimed).catch(() => undefined);
      return;
    }
    // Once the provider had its say, the row is never handed back for another send (review 11-01
    // round 2): the outcome is written again a few times, and left claimed if the database stays away.
    const data: Prisma.NotificationUpdateManyMutationInput =
      outcome.status === 'SENT' ? { status: 'SENT', sentAt: new Date(), providerMessageId: outcome.providerMessageId } : outcome;
    for (const [index, pauseMs] of SETTLE_PAUSES_MS.entries()) {
      try {
        await this.settle(id, claimed.claimedAt, data);
        // Meta may have answered before the id was stored (story 11-02): its statuses apply now.
        if (outcome.status === 'SENT' && outcome.providerMessageId) await this.webhook.applyPending(outcome.providerMessageId);
        return;
      } catch (error) {
        if (index === SETTLE_PAUSES_MS.length - 1) {
          this.logger.error(`Notification ${id} ${outcome.status} but not recorded: ${error instanceof Error ? error.name : 'unknown error'}`);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, pauseMs));
      }
    }
  }

  /** The QUEUED rows older than a minute and the claims older than ten, sent one after the other (the sweep, every minute). */
  async sweep(now = new Date()): Promise<number> {
    const rows = await this.prisma.notification.findMany({
      where: {
        OR: [
          { status: 'QUEUED', createdAt: { lt: new Date(now.getTime() - QUEUED_GRACE_MS) } },
          { status: 'SENDING', claimedAt: { lt: new Date(now.getTime() - SENDING_GRACE_MS) } },
        ],
      },
      orderBy: { createdAt: 'asc' },
      take: SWEEP_BATCH,
      select: { id: true },
    });
    for (const { id } of rows) await this.deliver(id, now);
    return rows.length;
  }

  /**
   * QUEUED (or a stale SENDING under the last attempt) → SENDING, by one conditional update:
   * whoever loses gets nothing. The reader's account row is read `FOR SHARE`: a deletion under way
   * (it locks that row first) makes the claim wait, then find nothing (review 11-01 round 2). A
   * stale claim at the last attempt ends FAILED · TOO_MANY_ATTEMPTS instead. One clock, the app's
   * (`now`), written and compared as UTC (`utc`), whatever the server's time zone.
   */
  private async claim(id: string, now: Date): Promise<Claimed | undefined> {
    const stale = utc(new Date(now.getTime() - SENDING_GRACE_MS));
    await this.prisma.$executeRaw(Prisma.sql`
      UPDATE "Notification" SET "status" = 'FAILED', "skipReason" = 'TOO_MANY_ATTEMPTS', "claimedAt" = NULL
      WHERE "id" = ${id}::uuid AND "status" = 'SENDING' AND "claimedAt" < ${stale} AND "attempts" >= ${MAX_ATTEMPTS}`);
    const [row] = await this.prisma.$queryRaw<Claimed[]>(Prisma.sql`
      UPDATE "Notification" n SET "status" = 'SENDING', "claimedAt" = ${utc(now)}, "attempts" = n."attempts" + 1
      WHERE n."id" = ${id}::uuid
        AND (n."status" = 'QUEUED' OR (n."status" = 'SENDING' AND n."claimedAt" < ${stale} AND n."attempts" < ${MAX_ATTEMPTS}))
        AND EXISTS (SELECT 1 FROM "User" u WHERE u."id" = n."userId" AND u."deletedAt" IS NULL FOR SHARE)
      RETURNING n."userId", n."kind", n."refId", n."attempts", n."claimedAt"`);
    return row;
  }

  /** Writes the outcome only over the claim this delivery made. */
  private async settle(id: string, claimedAt: Date, data: Prisma.NotificationUpdateManyMutationInput): Promise<void> {
    await this.prisma.notification.updateMany({ where: { id, status: 'SENDING', claimedAt }, data });
  }

  /** Sending threw before any outcome: back to QUEUED for the sweep, or FAILED after the last attempt. */
  private async release(id: string, { attempts, claimedAt }: Claimed): Promise<void> {
    await this.settle(
      id,
      claimedAt,
      attempts >= MAX_ATTEMPTS ? { status: 'FAILED', skipReason: 'TOO_MANY_ATTEMPTS', claimedAt: null } : { status: 'QUEUED', claimedAt: null },
    );
  }

  /** The account deletion hook: a deleted reader's outbox rows, consent and switches go with it. */
  async forgetReader(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.notification.deleteMany({ where: { userId } });
    await tx.notificationConsent.deleteMany({ where: { userId } });
    await tx.notificationPreference.deleteMany({ where: { userId } });
  }

  /**
   * Checked at each send, never cached (story 11-03): the reader said yes for a number that is still
   * theirs (another number verified since: a new yes is needed), and the kind's switch is on. A
   * number another account verified since is not theirs any more (11-01): NO_VERIFIED_NUMBER.
   * A security notice (`addressTo`) goes to the number its domain names instead.
   */
  private async attempt({ userId, kind, refId }: { userId: string; kind: NotificationKind; refId: string }): Promise<Outcome> {
    const address = this.addresses.get(kind);
    const to = address ? ((await address(refId)) ?? { status: 'SKIPPED' as const, skipReason: 'REF_GONE' as const }) : await this.consentedNumber(userId, kind);
    if (typeof to !== 'string') return to;
    const phone = to;
    // The number answered « STOP » (story 11-02): nothing goes to it until « START ».
    if ((await this.prisma.whatsAppOptOut.count({ where: { phoneE164: phone, optedOut: true } })) > 0) return { status: 'SKIPPED', skipReason: 'OPTED_OUT' };
    if (!this.sender.configured) return { status: 'SKIPPED', skipReason: 'NOT_CONFIGURED' };
    const language = await this.languageOf(userId);
    const renderer = this.renderers.get(kind);
    const params = renderer ? await renderer(refId, language, userId) : null;
    if (!params) return { status: 'SKIPPED', skipReason: 'REF_GONE' };
    try {
      const { providerMessageId } = await this.sender.send(phone, TEMPLATE_OF[kind], language, params);
      return { status: 'SENT', providerMessageId };
    } catch (error) {
      // Reduced to its type and code by the reporter: never the number or the parameters.
      this.reporter.capture(error, { source: 'notification', errorCode: 'PROVIDER_ERROR' });
      // The error's type only: its message may carry the number or the parameters (review 11-01 round 2).
      this.logger.warn(`WhatsApp ${TEMPLATE_OF[kind]} not sent: ${error instanceof Error ? error.name : 'unknown error'}`);
      return { status: 'FAILED', skipReason: 'PROVIDER_ERROR' };
    }
  }

  /** The number the reader said yes for, still theirs and with the kind's switch on; else why nothing goes. */
  private async consentedNumber(userId: string, kind: NotificationKind): Promise<string | Outcome> {
    const consent = await this.prisma.notificationConsent.findUnique({ where: { userId }, select: { phoneE164: true, consentedAt: true } });
    if (!consent) return { status: 'SKIPPED', skipReason: 'NO_CONSENT' };
    const holding = await this.phones.holdingSince(userId, consent.phoneE164, consent.consentedAt);
    if (holding === 'CHANGED') return { status: 'SKIPPED', skipReason: 'NO_CONSENT' };
    if (holding === 'TAKEN') return { status: 'SKIPPED', skipReason: 'NO_VERIFIED_NUMBER' };
    const switchOf = PREFERENCE_KIND_OF[kind];
    const preference = switchOf && (await this.prisma.notificationPreference.findUnique({ where: { userId_kind: { userId, kind: switchOf } }, select: { enabled: true } }));
    if (!preference?.enabled) return { status: 'SKIPPED', skipReason: 'KIND_OFF' };
    return consent.phoneE164;
  }

  /** The account's language (story 12-01), French when unset. */
  private async languageOf(userId: string): Promise<WhatsAppLanguage> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { locale: true } });
    return user?.locale === 'en' ? 'en' : 'fr';
  }
}
