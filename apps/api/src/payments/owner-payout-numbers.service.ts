import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import type { PayoutNumber, Prisma } from '../generated/prisma/client.js';
import { accountAuthors } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedShop, shopContacts } from '../shops/public/index.js';
import { databaseNow } from './database-clock.js';
import { sameName } from './payout-name.js';
import { confirmNumber, e164Of, effective, lockStore, maskedNumber, PAYOUT_NUMBER_BLOCKED, PAYOUT_NUMBER_DECIDED, promoteDue } from './payout-number.js';
import type { BlockPayoutNumberDto, DecidedPayoutNumberDto, DecidePayoutNumberDto, OwnerPayoutNumberListDto, PayablePayoutNumberListDto } from './payout-number.dto.js';
import { payoutNumberId, payoutNumberNotFound, payoutNumberStale } from './payout-number.errors.js';

/** The oldest numbers waiting, at most: the next ones show once these are decided. */
export const PAYOUT_QUEUE_MAX = 100;

/** In the confirmation's transaction; what it returns runs after the commit. */
export type ConfirmedHook = (tx: Prisma.TransactionClient, row: PayoutNumber) => Promise<() => void>;

const alreadyDecided = () => new ApiError(HttpStatus.CONFLICT, 'PAYOUT_NUMBER_ALREADY_DECIDED', 'Ce numéro a déjà été décidé.');
const ownShopRefusal = () => new ApiError(HttpStatus.CONFLICT, 'OWN_SHOP', 'C’est votre boutique : une autre personne doit décider.');
const notApproved = () => new ApiError(HttpStatus.CONFLICT, 'SHOP_NOT_APPROVED', 'La boutique n’est plus approuvée : son numéro ne peut pas être confirmé.');

/** The admin's side of the payout numbers (story 08-05): those the shop could not confirm alone. */
@Injectable()
export class OwnerPayoutNumbers {
  private hook: ConfirmedHook = async () => () => {};
  private blockedHook: ConfirmedHook = async () => () => {};

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** `payments` registers who is told of a confirmed number (this module reaches no controller). */
  onConfirmed(hook: ConfirmedHook): void {
    this.hook = hook;
  }

  /** The same, for a blocked number. */
  onBlocked(hook: ConfirmedHook): void {
    this.blockedHook = hook;
  }

  /** The numbers of these shops that are paid or about to be: those the admin may block. */
  async payable(storeIds: string[]): Promise<PayablePayoutNumberListDto> {
    const rows = await this.prisma.payoutNumber.findMany({ where: { storeId: { in: storeIds }, status: { in: ['ACTIVE', 'SCHEDULED'] } } });
    const now = await databaseNow(this.prisma);
    return {
      items: storeIds.flatMap((storeId) => {
        const { active, pending } = effective(rows.filter((row) => row.storeId === storeId), now);
        return [active && { row: active, status: 'ACTIVE' as const }, pending && { row: pending, status: 'SCHEDULED' as const }].flatMap((entry) =>
          entry
            ? [{ id: entry.row.id, storeId, status: entry.status, operator: entry.row.operator, phoneMasked: maskedNumber(entry.row.msisdn), holderName: entry.row.holderName, activeFrom: entry.row.activeFrom!.toISOString() }]
            : [],
        );
      }),
    };
  }

  /**
   * « Bloquer ce numéro » (review 2): a number paid or about to be is refused, with the admin's
   * reason, journaled; nothing is ever paid to it again without a new code and the admin's decision
   * (`PayoutNumbers.reviewReason`). Under the shop's lock, as every write of its numbers. Asked
   * again, it answers the same and writes nothing. It only stops money, so an admin may block a
   * number of their own shop.
   */
  async block(adminId: string, id: string, { reason }: BlockPayoutNumberDto): Promise<DecidedPayoutNumberDto> {
    const rowId = payoutNumberId(id);
    const found = await this.prisma.payoutNumber.findUnique({ where: { id: rowId }, select: { storeId: true } });
    if (!found) throw payoutNumberNotFound();
    const { blocked, deliver } = await this.prisma.$transaction(async (tx) => {
      await lockStore(tx, found.storeId);
      await promoteDue(tx, found.storeId);
      const row = await tx.payoutNumber.findUniqueOrThrow({ where: { id: rowId } });
      if (row.status === 'REFUSED') return { blocked: row, deliver: null };
      if (row.status !== 'ACTIVE' && row.status !== 'SCHEDULED') throw payoutNumberStale();
      const now = await databaseNow(tx);
      const updated = await tx.payoutNumber.update({ where: { id: row.id }, data: { status: 'REFUSED', holderName: null, decidedAt: now, decidedById: adminId, decisionReason: reason } });
      await this.audit.record(tx, {
        actorId: adminId,
        action: PAYOUT_NUMBER_BLOCKED,
        subjectType: 'Store',
        subjectId: row.storeId,
        reason,
        before: { status: row.status },
        after: { phone: maskedNumber(row.msisdn), operator: row.operator, status: 'REFUSED' },
      });
      return { blocked: updated, deliver: await this.blockedHook(tx, updated) };
    });
    deliver?.();
    return { id: blocked.id, status: blocked.status };
  }

  async list(): Promise<OwnerPayoutNumberListDto> {
    const rows = await this.prisma.payoutNumber.findMany({ where: { status: 'NEEDS_OWNER' }, orderBy: { updatedAt: 'asc' }, take: PAYOUT_QUEUE_MAX });
    const storeIds = rows.map((row) => row.storeId);
    const shops = await shopContacts(this.prisma, storeIds);
    const owners = await accountAuthors(this.prisma, [...shops.values()].flatMap((shop) => (shop.ownerId ? [shop.ownerId] : [])));
    // Every number that was ever confirmed, as `confirmNumber` counts them: a blocked one included.
    const others = await this.prisma.payoutNumber.findMany({ where: { storeId: { in: storeIds }, activeFrom: { not: null } } });
    const now = await databaseNow(this.prisma);
    return {
      items: rows.map((row) => {
        const shop = shops.get(row.storeId);
        const owner = shop?.ownerId ? owners.get(shop.ownerId) : undefined;
        const theirs = others.filter((other) => other.storeId === row.storeId);
        const { active } = effective(theirs, now);
        const ownerName = owner && !owner.deleted ? owner.name : null;
        const approvedName = shop?.ownerNameAtApproval ?? null;
        return {
          id: row.id,
          storeName: shop?.name ?? '',
          ownerName,
          approvedName,
          nameChanged: ownerName !== null && approvedName !== null && !sameName(ownerName, approvedName),
          operator: row.operator,
          phone: e164Of(row.msisdn),
          holderName: row.holderName,
          // Stored as a mismatch; with no name to compare with, the admin is told that instead.
          reason: row.reviewReason === 'NAME_MISMATCH' && approvedName === null ? ('NAME_UNRECORDED' as const) : row.reviewReason!,
          change: theirs.length > 0,
          currentPhoneMasked: active ? maskedNumber(active.msisdn) : null,
          askedAt: row.updatedAt.toISOString(),
        };
      }),
    };
  }

  /** Confirmed (paid at once if the shop's first, else in 72 h) or refused, with the admin's reason. */
  async decide(adminId: string, id: string, { confirm, reason }: DecidePayoutNumberDto): Promise<DecidedPayoutNumberDto> {
    const rowId = payoutNumberId(id);
    const found = await this.prisma.payoutNumber.findUnique({ where: { id: rowId }, select: { storeId: true } });
    if (!found) throw payoutNumberNotFound();
    const { decided, deliver } = await this.prisma.$transaction(async (tx) => {
      await lockStore(tx, found.storeId);
      await promoteDue(tx, found.storeId);
      const row = await tx.payoutNumber.findUniqueOrThrow({ where: { id: rowId } });
      if (row.status !== 'NEEDS_OWNER') throw row.decidedAt ? alreadyDecided() : payoutNumberStale();
      const shop = (await shopContacts(tx, [row.storeId])).get(row.storeId);
      if (shop?.ownerId === adminId) throw ownShopRefusal();
      const now = await databaseNow(tx);
      const decision = { decidedAt: now, decidedById: adminId, decisionReason: reason };
      await this.audit.record(tx, {
        actorId: adminId,
        action: PAYOUT_NUMBER_DECIDED,
        subjectType: 'Store',
        subjectId: row.storeId,
        reason,
        after: { phone: maskedNumber(row.msisdn), operator: row.operator, outcome: confirm ? 'CONFIRMED' : 'REFUSED' },
      });
      if (!confirm) {
        const refused = await tx.payoutNumber.update({ where: { id: row.id }, data: { ...decision, status: 'REFUSED', holderName: null } });
        return { decided: refused, deliver: null };
      }
      // A suspension taken meanwhile waits for this, or is seen here.
      if (!shop?.ownerId) throw notApproved();
      await ownApprovedShop(tx, shop.ownerId, { refusal: notApproved });
      const confirmed = await confirmNumber(tx, this.audit, row, adminId, decision, now);
      return { decided: confirmed, deliver: await this.hook(tx, confirmed) };
    });
    deliver?.();
    return { id: decided.id, status: decided.status };
  }
}
