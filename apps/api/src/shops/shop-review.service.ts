import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { type AuditLine, AuditService, SYSTEM_ACTOR_ID } from '../audit/public/index.js';
import { onceMoreIfCrossed } from '../common/errors/crossed-transaction.js';
import { ApiError } from '../common/errors/api-error.js';
import { deliverLater } from '../common/mail/deliver-later.js';
import { MailSender } from '../common/mail/mail-sender.js';
import { composeMail, type MailLocale, recipientLocale } from '../common/mail/templates.js';

import { Prisma, type StoreActivityType, type StoreStatus } from '../generated/prisma/client.js';
import { RoleGrants, type SessionUser } from '../identity/public/index.js';
import { VerifiedPhones } from '../phone-verification/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { APPLICATION_COLUMNS, toApplicationDto } from './shop-application.service.js';
import { type MailedDecision, shopDecisionMail } from './shop-decision-mail.js';
import {
  ShopCheck,
  type ShopCheckDto,
  type ShopApplicationDetailDto,
  ShopDecision,
  type ShopDecisionDto,
  type QueuedShopDto,
  type ReviewedShopDto,
} from './shop-review.dto.js';

/** The owner an email goes to: their address and account language (null: none chosen). */
type MailRecipient = { email: string; locale: MailLocale | null };

const phoneInUse = () =>
  new ApiError(HttpStatus.CONFLICT, 'PHONE_IN_USE', 'Une boutique validée a déjà ce numéro : demandez-en un autre au vendeur.');
const notFound = () => new ApiError(HttpStatus.NOT_FOUND, 'APPLICATION_NOT_FOUND', 'Cette demande de boutique est introuvable.');
const notPending = () => new ApiError(HttpStatus.CONFLICT, 'NOT_PENDING', 'Cette demande n’attend plus de validation.');
const ownerRenamed = () => new ApiError(HttpStatus.CONFLICT, 'OWNER_NAME_CHANGED', 'Le nom du compte a changé : relisez le dossier avant de valider.');
const ownerGone = () => new ApiError(HttpStatus.CONFLICT, 'OWNER_GONE', 'Le compte qui a demandé cette boutique n’existe plus.');
/** Décidé par l'humain le 02/12: an admin never decides on, nor ticks, their own application. */
const ownApplication = () =>
  new ApiError(HttpStatus.FORBIDDEN, 'OWN_APPLICATION', 'Votre propre demande : un autre admin doit la traiter.');

/** Two approvals at once of two shops with one number: the index Store_phone_approved_key refused the second. */
function isPhoneClash(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes('phone')
  );
}

/** The queue answers at most this many applications. */
export const SHOP_QUEUE_MAX = 200;

/** The journal's codes of a decision, and of the owner's reopening (ShopApplicationService.reopen). */
const DECISION_ACTIONS: Record<string, ShopDecision> = {
  SHOP_APPROVED: ShopDecision.APPROVED,
  SHOP_REFUSED: ShopDecision.REFUSED,
  SHOP_CHANGES_REQUESTED: ShopDecision.CHANGES_REQUESTED,
  SHOP_REOPENED: ShopDecision.REOPENED,
};
/** The journal's codes of a tick, as the history names them. */
const CHECK_HISTORY: Record<string, ShopDecision> = {
  SHOP_CHECK_SEEN: ShopDecision.CHECK_SEEN,
  SHOP_CHECK_CLEARED: ShopDecision.CHECK_CLEARED,
};
/** A tick is a journal line (story 03-04, Decisions): what was seen, by whom and when, no column. */
const CHECK_SEEN = 'SHOP_CHECK_SEEN';
const CHECK_CLEARED = 'SHOP_CHECK_CLEARED';
const CHECK_ACTIONS = [CHECK_SEEN, CHECK_CLEARED] as const;

/** The checks that apply to a shop of `activityType`, in `SHOP_CHECKS` order (packages/shared, `shopChecksFor`). */
export function checksFor(activityType: StoreActivityType | null): ShopCheck[] {
  if (activityType === 'SHOP_WITH_PREMISES') return [ShopCheck.IDENTITY, ShopCheck.RCCM];
  if (activityType === 'MARKET_STAND') return [ShopCheck.IDENTITY, ShopCheck.STAND_PHOTO];
  return [ShopCheck.IDENTITY];
}

const REVIEWED_COLUMNS = {
  id: true,
  slug: true,
  name: true,
  city: true,
  district: true,
  status: true,
  submittedAt: true,
  reviewedAt: true,
  owner: { select: { name: true } },
} as const satisfies Prisma.StoreSelect;

type ReviewedRow = Prisma.StoreGetPayload<{ select: typeof REVIEWED_COLUMNS }>;
/** A DTO's fields as a plain object (the mappers build object literals, never class instances). */
type Fields<T> = { [K in keyof T]: T[K] };

function toDto({ owner, ...row }: ReviewedRow): Fields<ReviewedShopDto> {
  return {
    ...row,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    // Listed shops always have an owner (the queue's filter); the seed shops never appear here.
    owner: { name: owner?.name ?? '' },
  };
}

const checkOf = (line: AuditLine) => (line.after as { check?: ShopCheck } | null)?.check ?? null;

/**
 * Each check's last line of the current round, folded oldest first: seen with who and when, or
 * cleared. A round starts at the application's last send (`sentAt` per shop): the ticks of an
 * earlier round, before a change request or a refusal, no longer count; the history keeps them
 * (décidé par l'humain le 02/12). A tick needs PENDING, so it always follows its round's send.
 */
function foldChecks(lines: AuditLine[], sentAt: Map<string, Date | null>): Map<string, Map<ShopCheck, AuditLine | null>> {
  const bySubject = new Map<string, Map<ShopCheck, AuditLine | null>>();
  for (const line of lines) {
    const check = checkOf(line);
    const since = sentAt.get(line.subjectId);
    if (!check || (since && line.createdAt < since)) continue;
    const checks = bySubject.get(line.subjectId) ?? new Map<ShopCheck, AuditLine | null>();
    checks.set(check, line.action === CHECK_SEEN ? line : null);
    bySubject.set(line.subjectId, checks);
  }
  return bySubject;
}

/** The decision to write: the status it leads to, its journal code, and the reason given. */
type Decision = { to: StoreStatus; action: string; mailed: MailedDecision; note: string | null };

/**
 * The admin's review of shop applications (story 03-01: the queue and approval; story 03-04:
 * refusal, change requests, the checks, the detail with its history, and the owner's email).
 * Called only from `@Roles('ADMIN')` routes of `admin`. Every decision and tick is refused on
 * the admin's own application (403 `OWN_APPLICATION`) and journaled in its own transaction.
 */
@Injectable()
export class ShopReviewService {
  private readonly logger = new Logger(ShopReviewService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly roles: RoleGrants,
    private readonly audit: AuditService,
    private readonly mail: MailSender,
    private readonly phones: VerifiedPhones,
  ) {}

  /**
   * The applications in `status`, oldest first, with their checks. An owner who deleted their
   * account stays listed (`ownerDeleted`: « Compte supprimé », only « Refuser »); the seed shops
   * (no owner) never are.
   */
  async queue(status: StoreStatus, admin: SessionUser): Promise<QueuedShopDto[]> {
    const rows = await this.prisma.store.findMany({
      where: { status, ownerId: { not: null } },
      orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
      take: SHOP_QUEUE_MAX,
      select: { ...REVIEWED_COLUMNS, activityType: true, phone: true, ownerId: true, owner: { select: { name: true, deletedAt: true } } },
    });
    const checks = foldChecks(
      await this.audit.history('Store', rows.map((r) => r.id), CHECK_ACTIONS),
      new Map(rows.map((r) => [r.id, r.submittedAt])),
    );
    const verified = await this.phones.of(rows.flatMap((r) => (r.phone && r.ownerId ? [{ userId: r.ownerId, phone: r.phone }] : [])));
    return rows.map(({ activityType, phone, ownerId, owner, ...row }) => {
      const deleted = Boolean(owner?.deletedAt);
      const seen = checks.get(row.id);
      return {
        ...toDto({ ...row, owner: { name: deleted ? '' : (owner?.name ?? '') } }),
        activityType,
        checks: checksFor(activityType).map((check) => ({ check, seen: Boolean(seen?.get(check)) })),
        phoneVerified: Boolean(phone && ownerId && verified.has(VerifiedPhones.key({ userId: ownerId, phone }))),
        ownedByYou: ownerId === admin.id,
        ownerDeleted: deleted,
      };
    });
  }

  /**
   * Every field of the application (the owner's own DTO, 03-03), its owner's name and email, the
   * full number, the checks with who ticked them, the history of decisions from the journal, and
   * the note of the last refusal or change request once the owner sent it again. 404 for an
   * unknown id or a seed shop.
   */
  async detail(id: string, admin: SessionUser): Promise<ShopApplicationDetailDto> {
    const row = await this.prisma.store.findFirst({
      where: { id, ownerId: { not: null } },
      select: { ...APPLICATION_COLUMNS, phone: true, ownerId: true, owner: { select: { name: true, email: true, deletedAt: true } } },
    });
    if (!row) throw notFound();
    const { phone, ownerId, owner, ...application } = row;
    const lines = await this.audit.history('Store', [id], [...Object.keys(DECISION_ACTIONS), ...CHECK_ACTIONS]);
    const decisions = lines.filter((line) => line.action in DECISION_ACTIONS);
    const names = await this.names(lines.map((line) => line.actorId));
    const deleted = Boolean(owner?.deletedAt);
    const history: ShopDecisionDto[] = lines.map((line) => ({
      decision: DECISION_ACTIONS[line.action] ?? CHECK_HISTORY[line.action]!,
      at: line.createdAt.toISOString(),
      by: line.actorId === SYSTEM_ACTOR_ID ? null : (names.get(line.actorId) ?? ''),
      reason: line.reason,
      check: checkOf(line),
    }));
    const verified = phone && ownerId ? await this.phones.of([{ userId: ownerId, phone }]) : new Set<string>();
    // Sent again after a change request or reopened after a refusal: the note kept by 03-03.
    const lastNoted = [...decisions].reverse().find((line) => line.action === 'SHOP_REFUSED' || line.action === 'SHOP_CHANGES_REQUESTED');
    const previousNote =
      application.reviewNote && lastNoted && (application.status === 'PENDING' || application.status === 'DRAFT')
        ? { note: application.reviewNote, at: lastNoted.createdAt.toISOString() }
        : null;
    return {
      ...(toApplicationDto(application) as Fields<ReturnType<typeof toApplicationDto>>),
      owner: { name: deleted ? '' : (owner?.name ?? ''), email: deleted ? null : (owner?.email ?? null), deleted },
      phone,
      ownedByYou: ownerId === admin.id,
      phoneVerified: verified.size > 0,
      checks: this.checkDtos(application.activityType, foldChecks(lines, new Map([[id, application.submittedAt]])).get(id), names),
      history,
      previousNote,
    };
  }

  /**
   * Approves the PENDING application `id`, in one transaction: the shop APPROVED with its
   * reviewer and date (and the optional note), its owner promoted to SELLER (never lowered: an
   * ADMIN stays ADMIN), and one journal line `SHOP_APPROVED` naming the admin. The status update
   * is conditional, so of two approvals at once one wins and the other gets 409 `NOT_PENDING`.
   * One approved shop per number (story 03-02): 409 `PHONE_IN_USE` when another approved shop has
   * its number, nothing changed; the index Store_phone_approved_key settles two approvals at once.
   * The owner is emailed after the commit, without awaiting it; a failed email never undoes it.
   */
  async approve(id: string, admin: SessionUser, note: string | null = null, seenName?: string): Promise<ReviewedShopDto> {
    let decided: { shop: ReviewedShopDto; owner: MailRecipient | null };
    try {
      // Once more if it crossed a copy's write (story 05-06: both lock the shop, then the books).
      decided = await onceMoreIfCrossed(() => this.approveOnce(id, admin, note || null, seenName));
    } catch (error) {
      if (isPhoneClash(error)) throw phoneInUse();
      throw error;
    }
    this.tell(decided.owner, decided.shop, { to: 'APPROVED', action: 'SHOP_APPROVED', mailed: 'APPROVED', note: note || null });
    return decided.shop;
  }

  /** « Refuser »: REFUSED with its reason (10–500 characters, checked by the DTO); offered for a deleted owner too. */
  refuse(id: string, admin: SessionUser, reason: string): Promise<ReviewedShopDto> {
    return this.decide(id, admin, { to: 'REFUSED', action: 'SHOP_REFUSED', mailed: 'REFUSED', note: reason }, { ownerMayBeGone: true });
  }

  /** « Demander un complément »: CHANGES_REQUESTED with its note; the owner edits and sends again (03-03). */
  requestChanges(id: string, admin: SessionUser, note: string): Promise<ReviewedShopDto> {
    return this.decide(id, admin, {
      to: 'CHANGES_REQUESTED',
      action: 'SHOP_CHANGES_REQUESTED',
      mailed: 'CHANGES_REQUESTED',
      note,
    });
  }

  /**
   * Ticks (`seen`) or unticks a check of the PENDING application `id`: one journal line naming
   * the admin, none when it already stands so. 400 `CHECK_NOT_APPLICABLE` for a check of another
   * kind of shop (« RCCM » for a market stand), 403 `OWN_APPLICATION`, 404, 409 `NOT_PENDING`.
   * Two ticks at once are serialised on the shop's row.
   */
  async setCheck(id: string, admin: SessionUser, check: ShopCheck, seen: boolean): Promise<ShopCheckDto[]> {
    const { activityType, sentAt, lines } = await this.prisma.$transaction(async (tx) => {
      const [shop] = await tx.$queryRaw<
        { ownerId: string | null; status: StoreStatus; activityType: StoreActivityType | null; submittedAt: Date | null }[]
      >`SELECT "ownerId", "status", "activityType", "submittedAt" FROM "Store" WHERE id = ${id}::uuid FOR UPDATE`;
      if (!shop?.ownerId) throw notFound();
      if (shop.ownerId === admin.id) throw ownApplication();
      if (shop.status !== 'PENDING') throw notPending();
      if (!checksFor(shop.activityType).includes(check))
        throw new ApiError(HttpStatus.BAD_REQUEST, 'CHECK_NOT_APPLICABLE', 'Cette vérification ne concerne pas ce type de boutique.');
      const round = new Map([[id, shop.submittedAt]]);
      const current = foldChecks(await this.audit.history('Store', [id], CHECK_ACTIONS, tx), round).get(id)?.get(check);
      if (Boolean(current) !== seen)
        await this.audit.record(tx, {
          actorId: admin.id,
          action: seen ? CHECK_SEEN : CHECK_CLEARED,
          subjectType: 'Store',
          subjectId: id,
          after: { check },
        });
      return { activityType: shop.activityType, sentAt: round, lines: await this.audit.history('Store', [id], CHECK_ACTIONS, tx) };
    });
    return this.checkDtos(activityType, foldChecks(lines, sentAt).get(id), await this.names(lines.map((line) => line.actorId)));
  }

  private checkDtos(
    activityType: StoreActivityType | null,
    seen: Map<ShopCheck, AuditLine | null> | undefined,
    names: Map<string, string>,
  ): ShopCheckDto[] {
    return checksFor(activityType).map((check) => {
      const line = seen?.get(check);
      return {
        check,
        seen: Boolean(line),
        seenAt: line?.createdAt.toISOString() ?? null,
        seenBy: line ? (names.get(line.actorId) ?? '') : null,
      };
    });
  }

  /** The names of the accounts `ids` (the journal holds ids only, no foreign key). */
  private async names(ids: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids)];
    if (!unique.length) return new Map();
    const users = await this.prisma.user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } });
    return new Map(users.map((u) => [u.id, u.name]));
  }

  /** Refusal and change request: one conditional update and its journal line, then the email. */
  private async decide(id: string, admin: SessionUser, decision: Decision, { ownerMayBeGone = false } = {}): Promise<ReviewedShopDto> {
    // Once more if it crossed a copy's write (story 05-06: both lock the shop, then the books).
    const { shop, owner } = await onceMoreIfCrossed(() => this.prisma.$transaction(async (tx) => {
      const found = await this.pendingOf(tx, id, admin);
      if (found.ownerDeleted && !ownerMayBeGone) throw ownerGone();
      const { count } = await tx.store.updateMany({
        where: { id, status: 'PENDING' },
        data: { status: decision.to, reviewedAt: new Date(), reviewedById: admin.id, reviewNote: decision.note },
      });
      if (count === 0) throw notPending();
      await this.audit.record(tx, {
        actorId: admin.id,
        action: decision.action,
        subjectType: 'Store',
        subjectId: id,
        reason: decision.note,
        before: { status: 'PENDING' },
        after: { status: decision.to },
      });
      const row = await tx.store.findUniqueOrThrow({ where: { id }, select: REVIEWED_COLUMNS });
      return { shop: toDto(row), owner: found.ownerDeleted ? null : found.owner };
    }));
    this.tell(owner, shop, decision);
    return shop;
  }

  /**
   * The application `id` as a decision needs it: 404 unknown or a seed shop, 403 the admin's own,
   * 409 `NOT_PENDING` once reviewed. Read in the decision's transaction; the update after it is
   * conditional on PENDING, so a decision in between still loses with 409.
   */
  private async pendingOf(tx: Prisma.TransactionClient, id: string, admin: SessionUser) {
    const shop = await tx.store.findFirst({
      where: { id, ownerId: { not: null } },
      select: { status: true, ownerId: true, phone: true, owner: { select: { name: true, email: true, locale: true, deletedAt: true } } },
    });
    if (!shop) throw notFound();
    if (shop.ownerId === admin.id) throw ownApplication();
    if (shop.status !== 'PENDING') throw notPending();
    const owner = shop.owner?.email ? { email: shop.owner.email, locale: shop.owner.locale } : null;
    return { phone: shop.phone, ownerId: shop.ownerId!, owner, ownerName: shop.owner?.name ?? null, ownerDeleted: Boolean(shop.owner?.deletedAt) };
  }

  private approveOnce(id: string, admin: SessionUser, note: string | null, seenName: string | undefined) {
    return this.prisma.$transaction(async (tx) => {
      const pending = await this.pendingOf(tx, id, admin);
      if (pending.ownerDeleted) throw ownerGone();
      // The name recorded below is the one the admin read (story 08-05, review 2).
      if (seenName !== undefined && seenName !== pending.ownerName) throw ownerRenamed();
      if (pending.phone) {
        const taken = await tx.store.findFirst({
          // A suspended shop keeps its number (story 10-03).
          where: { phone: pending.phone, status: { in: ['APPROVED', 'SUSPENDED'] }, id: { not: id } },
          select: { id: true },
        });
        if (taken) throw phoneInUse();
      }
      const { count } = await tx.store.updateMany({
        where: { id, status: 'PENDING', ownerId: { not: null } },
        // The name the approval saw: what a payout number's holder is compared with (story 08-05).
        data: { status: 'APPROVED', reviewedAt: new Date(), reviewedById: admin.id, reviewNote: note, ownerNameAtApproval: pending.ownerName },
      });
      if (count === 0) throw notPending();
      const shop = await tx.store.findUniqueOrThrow({ where: { id }, select: REVIEWED_COLUMNS });
      const ownerRole = await this.roles.promoteToSeller(pending.ownerId, tx);
      // The owner deleted their account meanwhile: nothing is approved (the transaction rolls back).
      if (ownerRole === null) throw ownerGone();
      await this.audit.record(tx, {
        actorId: admin.id,
        action: 'SHOP_APPROVED',
        subjectType: 'Store',
        subjectId: id,
        reason: note,
        before: { status: 'PENDING', ownerRole: ownerRole.before },
        after: { status: 'APPROVED', ownerRole: ownerRole.after },
      });
      return { shop: toDto(shop), owner: pending.owner };
    });
  }

  /**
   * Emails the owner the decision, after its commit, without holding the answer: a slow provider
   * never delays the admin (review P3-8). `deliverLater`: tried twice, then logged with the
   * provider's code, the decision and the shop, never the address.
   */
  private tell(owner: MailRecipient | null, shop: ReviewedShopDto, decision: Decision): void {
    if (!owner) return;
    // In the owner's account language (story 12-02); an account without one hears French.
    const locale = recipientLocale(owner.locale);
    deliverLater(this.mail, this.logger, () => composeMail(owner.email, locale, shopDecisionMail(decision.mailed, shop.name, decision.note, locale)), 'Shop decision email not delivered', {
      decision: decision.mailed,
      shopId: shop.id,
    });
  }
}
