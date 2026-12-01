import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import type { UserRole } from './session-user.js';

/** Higher means more power: a grant to a lower rank is a downgrade (rule C3, one role per account). */
/** A role before and after a grant; equal when nothing changed. */
export type RoleChange = { before: UserRole; after: UserRole };

export const ROLE_RANK: Readonly<Record<UserRole, number>> = { READER: 0, SELLER: 1, ADMIN: 2 };

/**
 * The role changes other modules may ask of `identity` (story 03-01): they never write
 * `User.role` themselves. Each runs inside the caller's transaction, so the change and what
 * caused it (an approved shop, its journal line) commit or fail together.
 */
@Injectable()
export class RoleGrants {
  /**
   * Makes the active account `userId` a SELLER, never lowering it: an ADMIN stays ADMIN, a
   * SELLER stays SELLER. Answers the role it held before and the one it holds afterwards
   * (rule D1 journals both), or null when no active account has this id (unknown or
   * deleted): nothing changed.
   */
  async promoteToSeller(userId: string, tx: Prisma.TransactionClient): Promise<RoleChange | null> {
    // Conditional: a concurrent grant to ADMIN is never overwritten by this one. Its count
    // says whether the account was a READER at that instant, so `before` cannot be stale.
    const { count } = await tx.user.updateMany({
      where: { id: userId, deletedAt: null, role: 'READER' },
      data: { role: 'SELLER' },
    });
    const account = await tx.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { role: true },
    });
    if (!account) return null;
    return { before: count === 1 ? 'READER' : account.role, after: account.role };
  }
}
