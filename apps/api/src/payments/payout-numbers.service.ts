import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { normalizeCameroonPhone, operatorOf } from '../common/phone/cameroon-phone.js';
import type { PayoutNumber, Prisma } from '../generated/prisma/client.js';
import type { PayoutNumberReview } from '../generated/prisma/enums.js';
import { accountAuthors, IdentityProof, type JwtClaims, lockActiveAccount, type SessionUser } from '../identity/public/index.js';
import { PurposeCodes } from '../phone-verification/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedShop, ownShop, shopContacts } from '../shops/public/index.js';
import { databaseNow } from './database-clock.js';
import { PayoutHolderChecks } from './payout-holder-checks.service.js';
import { nameReview } from './payout-name.js';
import { PayoutCancelLimit } from './payout-cancel-limit.js';
import { confirmNumber, CONFIRMED_NOTICE_MS, e164Of, effective, HOLDER_ANSWER_MS, IN_PROGRESS, isBlocked, lockStore, maskedNumber, PAYOUT_NUMBER_CANCELLED, promoteDue } from './payout-number.js';
import type { PayoutNumberViewDto, PayoutStep } from './payout-number.dto.js';
import { payoutNumberExpired, payoutNumberId, payoutNumberNotFound, payoutNumberStale } from './payout-number.errors.js';
import { PayoutNumberNotices } from './payout-number-notices.js';
import { HOLDER_NAMES, type HolderNames } from './provider/holder-names.js';

/** The code of a row is asked and checked under this context: it proves this number for this attempt only. */
const contextOf = (id: string) => `payout:${id}`;

/** A block is read this long, and longer while no number is paid (`blocks`). */
const BLOCK_SAID_MS = 30 * 24 * 3600_000;
const BLOCKS_MAX = 20;

/** Why a number in `status` can no longer be cancelled, or null: only the one on its way may be. */
function cancelRefusal(status: PayoutNumber['status']): ApiError | null {
  if (status === 'ACTIVE') return new ApiError(HttpStatus.CONFLICT, 'PAYOUT_NUMBER_ALREADY_ACTIVE', 'Ce numéro est déjà actif : saisissez-en un autre pour le changer.');
  return IN_PROGRESS.includes(status) ? null : payoutNumberStale();
}

const STEPS: Partial<Record<PayoutNumber['status'], PayoutStep>> = {
  CODE_SENT: 'CODE',
  HOLDER_PENDING: 'HOLDER_CHECK',
  AWAITING_SHOP: 'CONFIRM',
  NEEDS_OWNER: 'REVIEW',
  SCHEDULED: 'SCHEDULED',
};

/** What a new number asks besides itself (`IdentityProof`): the session's claims, the password typed, the caller's address. */
export type TypedProof = { claims: JwtClaims; current: string | undefined; clientIp: string };

/**
 * « Versements » of the shop's owner (story 08-05): the shop is always the session's, never one the
 * request names. Every write runs under the shop's lock and moves a row only from the state it
 * expects; every one needs an approved shop, but the cancel, which only keeps the old number (and
 * the read, so a suspended shop sees what it may cancel).
 */
@Injectable()
export class PayoutNumbers {
  constructor(
    private readonly prisma: PrismaService,
    private readonly codes: PurposeCodes,
    private readonly checks: PayoutHolderChecks,
    private readonly audit: AuditService,
    private readonly notices: PayoutNumberNotices,
    private readonly identity: IdentityProof,
    private readonly cancels: PayoutCancelLimit,
    @Inject(HOLDER_NAMES) private readonly holders: HolderNames,
  ) {}

  async read(userId: string): Promise<PayoutNumberViewDto> {
    const shop = await ownShop(this.prisma, userId);
    return this.view(shop.id, shop.approved);
  }

  /**
   * A new number, the first as a change: the account's password (or a fresh social sign-in) is
   * asked, so a stolen session alone sets none. Its code leaves first, then it takes the place of
   * an unconfirmed one.
   */
  async submit(user: SessionUser, typed: string, proof: TypedProof): Promise<PayoutNumberViewDto> {
    const phoneE164 = normalizeCameroonPhone(typed);
    if (!phoneE164) throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_PHONE', 'Entrez un numéro camerounais : 9 chiffres commençant par 6.', [{ field: 'phone', rules: ['cameroonPhone'] }]);
    const msisdn = phoneE164.slice(4);
    const operator = operatorOf(msisdn);
    if (!operator) throw new ApiError(HttpStatus.UNPROCESSABLE_ENTITY, 'PAYOUT_NUMBER_OPERATOR_UNKNOWN', 'Ce numéro n’est ni MTN ni Orange : entrez votre numéro Mobile Money.');
    const shop = await ownApprovedShop(this.prisma, user.id);
    await this.identity.prove(user, proof.claims, proof.current, proof.clientIp);
    // Refused before a code is paid for, and again under the lock.
    await this.allowed(this.prisma, shop.id, msisdn);

    const id = randomUUID();
    await this.codes.send(user, contextOf(id), phoneE164);
    await this.prisma.$transaction(async (tx) => {
      await lockStore(tx, shop.id);
      // A deletion that committed while this waited: no row, so no number of a deleted account is kept.
      if (!(await lockActiveAccount(tx, user.id))) throw new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Vous devez être connecté.');
      await ownApprovedShop(tx, user.id, { lock: 'update' });
      await promoteDue(tx, shop.id);
      await this.allowed(tx, shop.id, msisdn);
      // The number typed before is void, its code and its holder check with it.
      await tx.payoutNumber.updateMany({
        where: { storeId: shop.id, status: { in: ['CODE_SENT', 'HOLDER_PENDING', 'AWAITING_SHOP', 'NEEDS_OWNER'] } },
        data: { status: 'CANCELLED', holderName: null, cancelledAt: await databaseNow(tx) },
      });
      await tx.payoutNumber.create({ data: { id, storeId: shop.id, operator, msisdn } });
    });
    return this.view(shop.id, true);
  }

  /** « Renvoyer le code » to the number on its way. */
  async resend(user: SessionUser, id: string): Promise<PayoutNumberViewDto> {
    const shop = await ownApprovedShop(this.prisma, user.id);
    const row = await this.ownRow(this.prisma, shop.id, id);
    if (row.status !== 'CODE_SENT') throw payoutNumberStale();
    await this.codes.send(user, contextOf(row.id), e164Of(row.msisdn));
    return this.view(shop.id, true);
  }

  /** The code proves this number for this shop, once; then the holder is asked at once. */
  async verify(user: SessionUser, id: string, code: string): Promise<PayoutNumberViewDto> {
    const shop = await ownApprovedShop(this.prisma, user.id);
    const row = await this.ownRow(this.prisma, shop.id, id);
    if (row.status !== 'CODE_SENT') throw payoutNumberStale();
    await this.codes.check(
      user,
      contextOf(row.id),
      e164Of(row.msisdn),
      code,
      async (tx) => {
        await ownApprovedShop(tx, user.id, { lock: 'update' });
        const now = await databaseNow(tx);
        // Cancelled or replaced meanwhile: the code is not spent on it.
        const moved = await tx.payoutNumber.updateMany({ where: { id: row.id, status: 'CODE_SENT' }, data: { status: 'HOLDER_PENDING', codeVerifiedAt: now, nextHolderCheckAt: now } });
        if (moved.count !== 1) throw payoutNumberStale();
      },
      // Before the code's row is spent: the shop's lock comes before any row.
      (tx) => lockStore(tx, shop.id),
    );
    await this.checks.soon(row.id);
    return this.view(shop.id, true);
  }

  /** « Titulaire : … — c’est bien vous ? » */
  async answer(user: SessionUser, id: string, confirm: boolean): Promise<PayoutNumberViewDto> {
    const shop = await ownApprovedShop(this.prisma, user.id);
    const answered = await this.prisma.$transaction(async (tx) => {
      await lockStore(tx, shop.id);
      await ownApprovedShop(tx, user.id, { lock: 'update' });
      await promoteDue(tx, shop.id);
      const row = await this.ownRow(tx, shop.id, id);
      if (row.status !== 'AWAITING_SHOP') throw payoutNumberStale();
      const now = await databaseNow(tx);
      // A « Oui » to a name read long ago proves nothing now: the row is void, and stays void (committed).
      if (confirm && row.holderCheckedAt!.getTime() <= now.getTime() - HOLDER_ANSWER_MS) {
        await tx.payoutNumber.update({ where: { id: row.id }, data: { status: 'CANCELLED', holderName: null, cancelledAt: now } });
        return 'expired' as const;
      }
      if (!confirm) {
        await tx.payoutNumber.update({ where: { id: row.id }, data: { status: 'NEEDS_OWNER', reviewReason: 'SHOP_REJECTED' } });
        return null;
      }
      const reason = await this.reviewReason(tx, user.id, row);
      if (reason) {
        await tx.payoutNumber.update({ where: { id: row.id }, data: { status: 'NEEDS_OWNER', confirmedByShopAt: now, reviewReason: reason } });
        return null;
      }
      const confirmed = await confirmNumber(tx, this.audit, row, user.id, { confirmedByShopAt: now }, now);
      return this.notices.confirmed(tx, confirmed);
    });
    if (answered === 'expired') throw payoutNumberExpired();
    answered?.();
    return this.view(shop.id, true);
  }

  /**
   * The number on its way is dropped; a change not yet due never takes effect. This safety write has
   * its own limit, counted only when there is something to drop: a stolen session cannot use it up
   * with the other writes, nor with ids that name nothing. Those have a high ceiling of their own:
   * past it, the shop's number is read first without transaction nor lock (`pastCeiling`), and one
   * that has something to drop is still dropped.
   */
  async cancel(user: SessionUser, id: string): Promise<PayoutNumberViewDto> {
    const shop = await ownShop(this.prisma, user.id);
    if (this.cancels.missedOut(user.id)) await this.pastCeiling(shop.id, id);
    let counted = false;
    const dropping = this.prisma.$transaction(async (tx) => {
      await lockStore(tx, shop.id);
      await promoteDue(tx, shop.id);
      const row = await this.ownRow(tx, shop.id, id);
      const refusal = cancelRefusal(row.status);
      if (refusal) throw refusal;
      this.cancels.take(user.id);
      counted = true;
      // On the database's clock once more: never a number whose 72 h ended since.
      const cancelled = await tx.$executeRaw`
        UPDATE "PayoutNumber" SET "status" = 'CANCELLED', "holderName" = NULL,
          "cancelledAt" = clock_timestamp() AT TIME ZONE 'UTC', "updatedAt" = clock_timestamp() AT TIME ZONE 'UTC'
        WHERE "id" = ${row.id}::uuid AND "status" = ${row.status}::"PayoutNumberStatus"
          AND ("activeFrom" IS NULL OR "activeFrom" > clock_timestamp() AT TIME ZONE 'UTC')`;
      if (cancelled !== 1) throw payoutNumberStale();
      if (row.status === 'SCHEDULED')
        await this.audit.record(tx, { actorId: user.id, action: PAYOUT_NUMBER_CANCELLED, subjectType: 'Store', subjectId: shop.id, after: { phone: maskedNumber(row.msisdn), operator: row.operator } });
    });
    await dropping.catch((error: unknown) => {
      // Unknown, or nothing left to drop. Not the cancel's own 429, which had a number to drop.
      if (!counted && error instanceof ApiError && error.getStatus() !== HttpStatus.TOO_MANY_REQUESTS) this.cancels.miss(user.id);
      throw error;
    });
    return this.view(shop.id, shop.approved);
  }

  /**
   * A cancel past the ceiling of misses, from plain reads: an id that names no number of this shop is
   * refused by the limit, a number with nothing left to drop gets its own 409, any other goes on.
   */
  private async pastCeiling(storeId: string, id: string): Promise<void> {
    const wanted = payoutNumberId(id);
    // The scheduled one too: once due, it is the number paid and takes over from the active one.
    const rows = await this.prisma.payoutNumber.findMany({ where: { storeId, OR: [{ id: wanted }, { status: 'SCHEDULED' }] } });
    const row = rows.find((other) => other.id === wanted);
    if (!row) throw this.cancels.tooMany('perUserPayoutCancelMiss');
    const { active } = effective(rows, await databaseNow(this.prisma));
    // What `promoteDue` would have written, without writing it.
    const refusal = cancelRefusal(active?.id === row.id ? 'ACTIVE' : row.status === 'ACTIVE' ? 'REPLACED' : row.status);
    if (refusal) throw refusal;
  }

  /**
   * Why the admin decides instead of the shop, or null. A number this shop's history ever sent to
   * them (« Non », a name, a refusal) goes back to them, whatever the names say now.
   */
  private async reviewReason(tx: Prisma.TransactionClient, userId: string, row: PayoutNumber): Promise<PayoutNumberReview | null> {
    // Refused at a decision, or blocked: `REFUSED` either way.
    const earlier = await tx.payoutNumber.findMany({ where: { storeId: row.storeId, msisdn: row.msisdn, id: { not: row.id }, OR: [{ reviewReason: { not: null } }, { status: 'REFUSED' }] }, select: { status: true } });
    if (earlier.some((other) => other.status === 'REFUSED')) return 'REFUSED_BEFORE';
    if (earlier.length > 0) return 'FLAGGED_BEFORE';
    const account = (await accountAuthors(tx, [userId])).get(userId);
    const approved = (await shopContacts(tx, [row.storeId])).get(row.storeId)?.ownerNameAtApproval ?? null;
    return nameReview(account && !account.deleted ? account.name : null, approved, row.holderName ?? '');
  }

  private async allowed(db: Prisma.TransactionClient, storeId: string, msisdn: string): Promise<void> {
    const rows = await db.payoutNumber.findMany({ where: { storeId, status: { in: ['ACTIVE', ...IN_PROGRESS] } } });
    const { active, pending } = effective(rows, await databaseNow(db));
    if (pending?.status === 'SCHEDULED') throw new ApiError(HttpStatus.CONFLICT, 'PAYOUT_NUMBER_CHANGE_PENDING', 'Un changement est déjà prévu : annulez-le avant d’en saisir un autre.');
    if (active?.msisdn === msisdn) throw new ApiError(HttpStatus.CONFLICT, 'PAYOUT_NUMBER_UNCHANGED', 'C’est déjà votre numéro de versement.');
  }

  /** A row of this shop, or 404: another shop's id says nothing. */
  private async ownRow(db: Prisma.TransactionClient, storeId: string, id: string): Promise<PayoutNumber> {
    const row = await db.payoutNumber.findFirst({ where: { id: payoutNumberId(id), storeId } });
    if (!row) throw payoutNumberNotFound();
    return row;
  }

  /**
   * The blocks the shop reads, each with its reason: every block of the last 30 days, plus the latest
   * older one while no number is paid (`paid`: the page shows an active number). A number confirmed
   * again since its block is left out. Latest first, at most 20. A blocked row is a `REFUSED` one
   * that had been confirmed (`isBlocked`).
   */
  private blocks(storeId: string, paid: boolean) {
    return this.prisma.$queryRaw<{ msisdn: string; decisionReason: string | null; decidedAt: Date }[]>`
      WITH "said" AS (
        SELECT b."msisdn", b."decisionReason", b."decidedAt",
          b."decidedAt" > clock_timestamp() AT TIME ZONE 'UTC' - ${BLOCK_SAID_MS} * interval '1 millisecond' AS "recent"
        FROM "PayoutNumber" b
        WHERE b."storeId" = ${storeId}::uuid AND b."status" = 'REFUSED' AND b."confirmedAt" IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM "PayoutNumber" c WHERE c."storeId" = b."storeId" AND c."msisdn" = b."msisdn" AND c."confirmedAt" > b."decidedAt")
      )
      SELECT "msisdn", "decisionReason", "decidedAt" FROM "said"
      WHERE "recent" OR (NOT ${paid}::boolean AND "decidedAt" = (SELECT max("decidedAt") FROM "said" WHERE NOT "recent"))
      ORDER BY "decidedAt" DESC LIMIT ${BLOCKS_MAX}`;
  }

  private async view(storeId: string, canEdit: boolean): Promise<PayoutNumberViewDto> {
    const rows = await this.prisma.payoutNumber.findMany({ where: { storeId }, orderBy: { createdAt: 'desc' }, take: 20 });
    const now = await databaseNow(this.prisma);
    const { active, pending } = effective(rows, now);
    // The last number approved or blocked, when it is recent: said on the seller's pages (a mail may be lost).
    const since = new Date(now.getTime() - CONFIRMED_NOTICE_MS);
    const [approved, blocked, refused] = await Promise.all([
      this.prisma.payoutNumber.findFirst({ where: { storeId, status: { in: ['SCHEDULED', 'ACTIVE', 'REPLACED'] }, confirmedAt: { gt: since } }, orderBy: { confirmedAt: 'desc' } }),
      this.prisma.payoutNumber.findFirst({ where: { storeId, status: 'REFUSED', confirmedAt: { not: null }, decidedAt: { gt: since } }, orderBy: { decidedAt: 'desc' } }),
      // The latest refusal or block, however many numbers came before it.
      this.prisma.payoutNumber.findFirst({ where: { storeId, status: 'REFUSED' }, orderBy: { decidedAt: 'desc' } }),
    ]);
    const recent = blocked && (!approved || blocked.decidedAt! >= approved.confirmedAt!) ? blocked : approved;
    // Older rows than the latest attempts never hold the active or the pending one, but be sure.
    const current = active ?? (await this.prisma.payoutNumber.findFirst({ where: { storeId, status: 'ACTIVE' } }));
    const blocks = await this.blocks(storeId, current !== null);
    // The latest refusal or block stands while no number was typed since.
    const stands = refused && !rows.some((row) => row.createdAt > refused.decidedAt!);
    return {
      active: current && {
        id: current.id,
        operator: current.operator,
        phoneMasked: maskedNumber(current.msisdn),
        holderName: current.holderName,
        checkedAt: current.holderCheckedAt?.toISOString() ?? null,
        activeFrom: current.activeFrom!.toISOString(),
      },
      pending: pending && {
        id: pending.id,
        step: STEPS[pending.status]!,
        operator: pending.operator,
        phoneMasked: maskedNumber(pending.msisdn),
        holderName: pending.holderName,
        activeFrom: pending.activeFrom?.toISOString() ?? null,
      },
      refused: stands ? { phoneMasked: maskedNumber(refused.msisdn), reason: refused.decisionReason ?? '', decidedAt: refused.decidedAt!.toISOString(), blocked: isBlocked(refused) } : null,
      blockedNumbers: blocks.map((row) => ({ phoneMasked: maskedNumber(row.msisdn), reason: row.decisionReason ?? '', decidedAt: row.decidedAt.toISOString() })),
      notice: recent && {
        change: recent.change,
        phoneMasked: maskedNumber(recent.msisdn),
        confirmedAt: recent.confirmedAt!.toISOString(),
        activeFrom: recent.activeFrom!.toISOString(),
        blockedAt: isBlocked(recent) ? recent.decidedAt!.toISOString() : null,
      },
      canEdit,
      holderCheckOpen: this.holders.available,
    };
  }
}
