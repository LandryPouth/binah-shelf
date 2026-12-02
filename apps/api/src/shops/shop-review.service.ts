import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma, type StoreStatus } from '../generated/prisma/client.js';
import { RoleGrants, type SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ReviewedShopDto } from './shop-review.dto.js';

const phoneInUse = () =>
  new ApiError(HttpStatus.CONFLICT, 'PHONE_IN_USE', 'Une boutique validée a déjà ce numéro : demandez-en un autre au vendeur.');

/** Two approvals at once of two shops with one number: the index Store_phone_approved_key refused the second. */
function isPhoneClash(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes('phone')
  );
}

/** The queue answers at most this many applications (story 03-04 pages it). */
export const SHOP_QUEUE_MAX = 200;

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

function toDto({ owner, ...row }: ReviewedRow): ReviewedShopDto {
  return {
    ...row,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    // Listed shops always have an owner (the queue's filter); the seed shops never appear here.
    owner: { name: owner?.name ?? '' },
  };
}

/**
 * The admin's review of shop applications (story 03-01: the queue and approval; refusal and
 * change requests in 03-04). Called only from `@Roles('ADMIN')` routes of `admin`.
 */
@Injectable()
export class ShopReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly roles: RoleGrants,
    private readonly audit: AuditService,
  ) {}

  /** The applications in `status` whose owner still has an account, oldest first. */
  async queue(status: StoreStatus): Promise<ReviewedShopDto[]> {
    const rows = await this.prisma.store.findMany({
      where: { status, owner: { is: { deletedAt: null } } },
      orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
      take: SHOP_QUEUE_MAX,
      select: REVIEWED_COLUMNS,
    });
    return rows.map(toDto);
  }

  /**
   * Approves the PENDING application `id`, in one transaction: the shop APPROVED with its
   * reviewer and date, its owner promoted to SELLER (never lowered: an ADMIN stays ADMIN),
   * and one journal line `SHOP_APPROVED` naming the admin. The status update is conditional,
   * so of two approvals at once one wins and the other gets 409 `NOT_PENDING`. One approved shop
   * per number (story 03-02): 409 `PHONE_IN_USE` when another approved shop has its number,
   * nothing changed; the index Store_phone_approved_key settles two approvals at once.
   */
  async approve(id: string, admin: SessionUser): Promise<ReviewedShopDto> {
    try {
      return await this.approveOnce(id, admin);
    } catch (error) {
      if (isPhoneClash(error)) throw phoneInUse();
      throw error;
    }
  }

  private approveOnce(id: string, admin: SessionUser): Promise<ReviewedShopDto> {
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const pending = await tx.store.findFirst({ where: { id, status: 'PENDING' }, select: { phone: true } });
      if (pending?.phone) {
        const taken = await tx.store.findFirst({
          where: { phone: pending.phone, status: 'APPROVED', id: { not: id } },
          select: { id: true },
        });
        if (taken) throw phoneInUse();
      }
      const { count } = await tx.store.updateMany({
        where: { id, status: 'PENDING', ownerId: { not: null } },
        data: { status: 'APPROVED', reviewedAt: now, reviewedById: admin.id, reviewNote: null },
      });
      if (count === 0) {
        const exists = await tx.store.findFirst({ where: { id, ownerId: { not: null } }, select: { id: true } });
        if (!exists)
          throw new ApiError(HttpStatus.NOT_FOUND, 'APPLICATION_NOT_FOUND', 'Cette demande de boutique est introuvable.');
        throw new ApiError(HttpStatus.CONFLICT, 'NOT_PENDING', 'Cette demande n’attend plus de validation.');
      }
      const shop = await tx.store.findUniqueOrThrow({ where: { id }, select: { ...REVIEWED_COLUMNS, ownerId: true } });
      const ownerRole = await this.roles.promoteToSeller(shop.ownerId!, tx);
      // The owner deleted their account meanwhile: nothing is approved (the transaction rolls back).
      if (ownerRole === null)
        throw new ApiError(HttpStatus.CONFLICT, 'OWNER_GONE', 'Le compte qui a demandé cette boutique n’existe plus.');
      await this.audit.record(tx, {
        actorId: admin.id,
        action: 'SHOP_APPROVED',
        subjectType: 'Store',
        subjectId: id,
        before: { status: 'PENDING', ownerRole: ownerRole.before },
        after: { status: 'APPROVED', ownerRole: ownerRole.after },
      });
      const { ownerId: _owner, ...row } = shop;
      return toDto(row);
    });
  }
}
