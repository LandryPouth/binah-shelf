import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';

/** Whether `orderId` may not be cancelled now, read in the cancel's transaction, the order's row locked. */
export type OrderCancelGuard = (tx: Prisma.TransactionClient, orderId: string) => Promise<boolean>;

/**
 * Story 08-01: an order whose payment is under way is not cancelled by its reader (the money could
 * arrive after it). `orders` never imports `payments` (`orders-no-payments`): `payments` registers
 * here how to tell, as modules do with `AccountDeletionHooks`.
 */
@Injectable()
export class OrderCancelGuards {
  private readonly guards: OrderCancelGuard[] = [];

  register(guard: OrderCancelGuard): void {
    this.guards.push(guard);
  }

  /** Called by the reader's cancel only, once it holds the order's row. */
  async blocked(tx: Prisma.TransactionClient, orderId: string): Promise<boolean> {
    for (const guard of this.guards) if (await guard(tx, orderId)) return true;
    return false;
  }
}
