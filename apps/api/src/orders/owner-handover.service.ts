import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import type { OrderStatus } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { HANDOVER_LOCKS_MAX, HANDOVER_RENEWALS_MAX } from './handover-lock.js';
import { transition } from './order-transitions.js';
import type { OwnerOrderDto } from './owner-handover.dto.js';

/** Queues a message for the order's reader in `tx`, delivered once committed. */
export type HandedOverHook = (tx: Prisma.TransactionClient, orderId: string, at: Date) => Promise<{ deliver(): Promise<unknown> }>;

const REF = /^BNH-\d{4}-\d{4}$/;
const orderNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'ORDER_NOT_FOUND', 'Cette commande est introuvable.');
const notReady = () => new ApiError(HttpStatus.CONFLICT, 'ORDER_NOT_READY', 'Ce colis n’est pas prêt : rien à confirmer.');
const alreadyHandedOver = () => new ApiError(HttpStatus.CONFLICT, 'ORDER_ALREADY_HANDED_OVER', 'Ce colis est déjà remis.');
const ownOrder = () => new ApiError(HttpStatus.CONFLICT, 'OWN_ORDER', 'Vous êtes l’acheteur ou la boutique de cette commande : un autre administrateur la confirme.');

const OWNER_SELECT = {
  ref: true,
  status: true,
  mode: true,
  totalXaf: true,
  readyAt: true,
  handedOverAt: true,
  handedOverByAdmin: true,
  handoverCodeLocks: true,
  handoverCodeRenewals: true,
  items: { select: { title: true, storeName: true, storeDistrict: true }, orderBy: [{ title: 'asc' }, { id: 'asc' }] },
} satisfies Prisma.OrderSelect;
type OwnerRow = Prisma.OrderGetPayload<{ select: typeof OWNER_SELECT }>;

/**
 * The owner's way out when no code works (story 09-03): reads one order by its ref, and confirms
 * its handover by hand with a reason (a reader without their phone, a suspended shop with ready
 * parcels). The admin desk calls it through `orders/public`; `orders` stays the only writer of
 * `Order`. Never reads nor returns the code.
 */
@Injectable()
export class OwnerHandover {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Queues the reader's « Colis remis » in the handover's transaction; set by `OrdersModule`. */
  private handedOver: HandedOverHook | undefined;

  /** `OrdersModule` registers 09-02's tracking here at init (the desk's module stays controller-free). */
  onHandedOver(hook: HandedOverHook): void {
    this.handedOver = hook;
  }

  async read(ref: string): Promise<OwnerOrderDto> {
    if (!REF.test(ref)) throw orderNotFound();
    const row = await this.prisma.order.findUnique({ where: { ref }, select: OWNER_SELECT });
    if (!row) throw orderNotFound();
    return toDto(row);
  }

  /**
   * READY_FOR_HANDOVER → HANDED_OVER by the owner: `handedOverAt`, `handedOverBy` = the owner,
   * `handedOverByAdmin`, the history row and the journal line `ORDER_HANDED_OVER_BY_ADMIN` with the
   * reason, in one transaction under the order's row lock. Whatever the shop's standing (a
   * suspended shop's ready parcels close only this way). Already handed over: 409
   * `ORDER_ALREADY_HANDED_OVER`; not ready yet: 409 `ORDER_NOT_READY`; the admin's own order (buyer or
   * shop owner): 409 `OWN_ORDER`; nothing written. Like the
   * shop's handover (story 09-02), it queues the reader's `ORDER_HANDED_OVER` in the same
   * transaction and sends it once committed (review 2, P2-a).
   */
  async confirm(adminId: string, ref: string, reason: string, now: Date = new Date()): Promise<OwnerOrderDto> {
    if (!REF.test(ref)) throw orderNotFound();
    // Without the hook the reader's « Colis remis » would be skipped silently (review 3, P3).
    const handedOver = this.handedOver;
    if (!handedOver) throw new Error('OwnerHandover: the handed-over hook is not registered (OrdersModule.onModuleInit)');
    let queued: { deliver(): Promise<unknown> } | undefined;
    const outcome = await this.prisma.$transaction(async (tx): Promise<{ refused: ApiError } | { order: OwnerOrderDto }> => {
      const [row] = await tx.$queryRaw<Array<{ id: string; status: OrderStatus; buyerId: string; shopOwnerId: string | null }>>(Prisma.sql`
        SELECT o."id", o."status"::text AS "status", o."buyerId", s."ownerId" AS "shopOwnerId"
        FROM "Order" o JOIN "Store" s ON s."id" = o."storeId" WHERE o."ref" = ${ref} FOR UPDATE OF o`);
      if (!row) return { refused: orderNotFound() };
      // Never one's own order, as buyer or as the shop (review 3, P3): someone else must vouch for it.
      if (row.buyerId === adminId || row.shopOwnerId === adminId) return { refused: ownOrder() };
      const order = { id: row.id, status: row.status };
      if (order.status === 'HANDED_OVER') return { refused: alreadyHandedOver() };
      if (order.status !== 'READY_FOR_HANDOVER') return { refused: notReady() };
      await tx.order.update({ where: { id: order.id }, data: { handedOverAt: now, handedOverBy: adminId, handedOverByAdmin: true } });
      if (!(await transition(tx, order, 'HANDED_OVER', adminId, now))) throw new Error(`Order ${ref} moved under its lock`);
      await this.audit.record(tx, {
        actorId: adminId,
        action: 'ORDER_HANDED_OVER_BY_ADMIN',
        subjectType: 'Order',
        subjectId: order.id,
        reason,
        before: { status: 'READY_FOR_HANDOVER' },
        after: { status: 'HANDED_OVER', handedOverAt: now.toISOString(), orderRef: ref },
      });
      queued = await handedOver(tx, order.id, now);
      return { order: toDto(await tx.order.findUniqueOrThrow({ where: { id: order.id }, select: OWNER_SELECT })) };
    });
    if ('refused' in outcome) throw outcome.refused;
    void queued?.deliver();
    return outcome.order;
  }
}

function toDto(row: OwnerRow): OwnerOrderDto {
  const first = row.items[0];
  return {
    ref: row.ref,
    status: row.status,
    mode: row.mode,
    shopName: first?.storeName ?? '',
    shopDistrict: first?.storeDistrict ?? '',
    titles: row.items.map((item) => item.title),
    totalXaf: row.totalXaf,
    readyAt: row.readyAt,
    handedOverAt: row.handedOverAt,
    handedOverByAdmin: row.handedOverByAdmin,
    handoverBlocked: row.status === 'READY_FOR_HANDOVER' && row.handoverCodeLocks >= HANDOVER_LOCKS_MAX,
    // Whether the reader may still end a blocked code alone (review 2, P3): never the code itself.
    renewalsLeft: row.status === 'READY_FOR_HANDOVER' ? Math.max(0, HANDOVER_RENEWALS_MAX - row.handoverCodeRenewals) : null,
  };
}
