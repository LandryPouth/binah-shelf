import { Injectable, Logger } from '@nestjs/common';
import { WhatsAppMessageSender, type WhatsAppLanguage, type WhatsAppMessageTemplate } from '../common/phone-messages/whatsapp-message-sender.js';
import { ErrorReporter } from '../common/reporting/error-reporter.js';
import { Prisma } from '../generated/prisma/client.js';
import type { NotificationKind, NotificationSkipReason } from '../generated/prisma/enums.js';
import { VerifiedPhones } from '../phone-verification/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** The Meta template of each kind (one template name per kind, in each language). */
const TEMPLATE_OF: Readonly<Record<NotificationKind, WhatsAppMessageTemplate>> = {
  REQUEST_ANSWERED: 'request_answered',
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

/** What a notification is about, as the domain that asks for it names it. */
export type NotificationRef = { type: string; id: string };

export type NotifyInput = { userId: string; kind: NotificationKind; ref: NotificationRef };

/**
 * The template's parameters, rebuilt from the ref in the recipient's language by the domain that
 * registered the kind; null when what it was about is gone.
 */
export type NotificationRenderer = (refId: string, language: WhatsAppLanguage) => Promise<string[] | null>;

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

  constructor(
    private readonly prisma: PrismaService,
    private readonly sender: WhatsAppMessageSender,
    private readonly phones: VerifiedPhones,
    private readonly reporter: ErrorReporter,
  ) {}

  /** Called once by the domain that owns `kind`, at module init. */
  render(kind: NotificationKind, renderer: NotificationRenderer): void {
    this.renderers.set(kind, renderer);
  }

  /** Writes the QUEUED row in `tx`; the caller delivers it once `tx` committed. */
  async notify(tx: Prisma.TransactionClient, { userId, kind, ref }: NotifyInput): Promise<QueuedNotification> {
    const { id } = await tx.notification.create({ data: { userId, kind, refType: ref.type, refId: ref.id }, select: { id: true } });
    return { id, deliver: () => this.deliver(id) };
  }

  /** Sends a QUEUED row once and records what became of it. Never throws. */
  async deliver(id: string, now = new Date()): Promise<void> {
    let claimed: Claimed | undefined;
    try {
      claimed = await this.claim(id, now);
      if (!claimed) return;
      const outcome = await this.attempt(claimed);
      await this.settle(id, claimed.claimedAt, outcome.status === 'SENT' ? { status: 'SENT', sentAt: new Date(), providerMessageId: outcome.providerMessageId } : outcome);
    } catch (error) {
      this.logger.error(`Notification ${id} not delivered: ${error instanceof Error ? error.name : 'unknown error'}`);
      if (claimed) await this.release(id, claimed).catch(() => undefined);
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

  /** QUEUED (or a stale SENDING) → SENDING, by one conditional update: whoever loses gets nothing. */
  private async claim(id: string, now: Date): Promise<Claimed | undefined> {
    const stale = new Date(now.getTime() - SENDING_GRACE_MS);
    const [row] = await this.prisma.$queryRaw<Claimed[]>(Prisma.sql`
      UPDATE "Notification" SET "status" = 'SENDING', "claimedAt" = clock_timestamp(), "attempts" = "attempts" + 1
      WHERE "id" = ${id}::uuid AND ("status" = 'QUEUED' OR ("status" = 'SENDING' AND "claimedAt" < ${stale}))
      RETURNING "userId", "kind", "refId", "attempts", "claimedAt"`);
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

  /** The account deletion hook: a deleted reader's outbox rows go with it. */
  async forgetReader(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.notification.deleteMany({ where: { userId } });
  }

  private async attempt({ userId, kind, refId }: { userId: string; kind: NotificationKind; refId: string }): Promise<Outcome> {
    const phone = await this.phones.latestOf(userId);
    if (!phone) return { status: 'SKIPPED', skipReason: 'NO_VERIFIED_NUMBER' };
    if (!this.sender.configured) return { status: 'SKIPPED', skipReason: 'NOT_CONFIGURED' };
    const language = await this.languageOf(userId);
    const renderer = this.renderers.get(kind);
    const params = renderer ? await renderer(refId, language) : null;
    if (!params) return { status: 'SKIPPED', skipReason: 'REF_GONE' };
    try {
      const { providerMessageId } = await this.sender.send(phone, TEMPLATE_OF[kind], language, params);
      return { status: 'SENT', providerMessageId };
    } catch (error) {
      // Reduced to its type and code by the reporter: never the number or the parameters.
      this.reporter.capture(error, { source: 'notification', errorCode: 'PROVIDER_ERROR' });
      this.logger.warn(`WhatsApp ${TEMPLATE_OF[kind]} not sent: ${error instanceof Error ? error.message.replace(/\+?\d[\d\s]{6,}/g, '•••') : 'unknown error'}`);
      return { status: 'FAILED', skipReason: 'PROVIDER_ERROR' };
    }
  }

  /** The account's language (story 12-01), French when unset. */
  private async languageOf(userId: string): Promise<WhatsAppLanguage> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { locale: true } });
    return user?.locale === 'en' ? 'en' : 'fr';
  }
}
