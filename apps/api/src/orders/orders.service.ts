import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { CartService, lockCart } from '../cart/public/index.js';
import { CatalogCopiesService } from '../catalog/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { onceMoreIfCrossed } from '../common/errors/crossed-transaction.js';
import { Prisma } from '../generated/prisma/client.js';
import { lockActiveAccount } from '../identity/public/index.js';
import { StockHolds } from '../inventory/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { shopPickup } from '../shops/public/index.js';
import { orderRef } from './order-ref.js';
import type { OrderDto } from './orders.dto.js';

const cartEmpty = () => new ApiError(HttpStatus.CONFLICT, 'CART_EMPTY', 'Votre panier est vide.');
const copiesUnavailable = (listingIds: string[]) =>
  new ApiError(HttpStatus.CONFLICT, 'COPIES_UNAVAILABLE', "Un livre de votre panier n'est plus disponible en cette quantité.", { listingIds });
const orderNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'ORDER_NOT_FOUND', 'Cette commande est introuvable.');
const accountGone = () => new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Vous devez être connecté.');
const crossed = () => new ApiError(HttpStatus.CONFLICT, 'ORDER_CROSSED', 'Votre commande a croisé une autre opération. Réessayez.');
const tooManyPending = () =>
  new ApiError(HttpStatus.CONFLICT, 'TOO_MANY_PENDING_ORDERS', 'Vous avez déjà trop de commandes en attente de paiement. Payez-en une ou attendez la fin de sa réservation.');

/**
 * At most this many orders awaiting payment with live holds per reader (review of 07-01, round 1):
 * one account cannot keep a shop's stock held without end. The owner may revise it (plan Decisions).
 */
export const MAX_PENDING_ORDERS = 3;

const ORDER_SELECT = {
  id: true,
  ref: true,
  status: true,
  mode: true,
  storeId: true,
  booksXaf: true,
  deliveryFeeXaf: true,
  totalXaf: true,
  holdExpiresAt: true,
  createdAt: true,
  items: {
    select: {
      listingId: true,
      quantity: true,
      unitPriceXaf: true,
      title: true,
      author: true,
      editionLabel: true,
      isbn: true,
      condition: true,
      photoUrl: true,
      storeName: true,
      storeDistrict: true,
    },
    orderBy: [{ title: 'asc' }, { id: 'asc' }],
  },
} as const satisfies Prisma.OrderSelect;

type OrderRow = Prisma.OrderGetPayload<{ select: typeof ORDER_SELECT }>;
type CopyFact = Awaited<ReturnType<CatalogCopiesService['facts']>>[number];

/**
 * Orders (story 07-01): created from the reader's cart, with the snapshot of what was bought and
 * the copies held through `inventory/public`'s `StockHolds` in the SAME transaction (an order
 * never exists without its holds, nor the reverse). Every read is the buyer's own: keyed on the
 * session's user id, never on an id from the request. The only writer of the order tables.
 */
@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cart: CartService,
    private readonly catalog: CatalogCopiesService,
    private readonly holds: StockHolds,
  ) {}

  /**
   * Creates the order of the reader's cart: `created` (201) or, for a key already used by this
   * reader, the order it made (`repeat`, 200). Empty cart: `CART_EMPTY`; a copy no longer
   * available in its quantity: `COPIES_UNAVAILABLE` naming them, nothing written, the cart kept.
   */
  async create(buyerId: string, idempotencyKey: string, now: Date = new Date()): Promise<{ outcome: 'created' | 'repeat'; order: OrderDto }> {
    const made = await this.byKey(this.prisma, buyerId, idempotencyKey);
    if (made) return { outcome: 'repeat', order: await this.toDto(made) };
    let attempt: { ref: string; created: boolean };
    try {
      attempt = await this.createOnce(buyerId, idempotencyKey, now);
    } catch (error) {
      // Two calls with the same key at once on two connections: the second waits on the cart's
      // lock and reads the first's order; this is the last guard (the unique key), read back.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const again = await this.byKey(this.prisma, buyerId, idempotencyKey);
        if (again) return { outcome: 'repeat', order: await this.toDto(again) };
      }
      throw error;
    }
    const row = await this.prisma.order.findUniqueOrThrow({ where: { ref: attempt.ref }, select: ORDER_SELECT });
    return { outcome: attempt.created ? 'created' : 'repeat', order: await this.toDto(row) };
  }

  /** The buyer's own order of reference `ref`; another reader's, or none: `ORDER_NOT_FOUND`. */
  async read(buyerId: string, ref: string): Promise<OrderDto> {
    const row = await this.prisma.order.findFirst({ where: { ref, buyerId }, select: ORDER_SELECT });
    if (!row) throw orderNotFound();
    return this.toDto(row);
  }

  /**
   * One transaction: the account held live, the cart's lock (so two tabs order one after the
   * other), the key read again under it, the cart's lines and their facts, the holds
   * (`reserveIn`, `holderRef` = the new order's id), the order, its items and first history row,
   * then the cart emptied. Run once more if Postgres broke a deadlock against it.
   */
  private createOnce(buyerId: string, idempotencyKey: string, now: Date): Promise<{ ref: string; created: boolean }> {
    return onceMoreIfCrossed(
      () =>
        this.prisma.$transaction(async (tx) => {
          if (!(await lockActiveAccount(tx, buyerId))) throw accountGone();
          await lockCart(tx, buyerId);
          const made = await this.byKey(tx, buyerId, idempotencyKey);
          if (made) return { ref: made.ref, created: false };
          // Counted under the account's and the cart's locks: two orders at once cannot both pass.
          const pending = await tx.order.count({ where: { buyerId, status: 'PENDING_PAYMENT', holdExpiresAt: { gt: now } } });
          if (pending >= MAX_PENDING_ORDERS) throw tooManyPending();

          const cart = await this.cart.linesIn(tx, buyerId);
          if (!cart) throw cartEmpty();
          const listingIds = cart.lines.map((line) => line.listingId);
          // A copy gone, not public, or of another shop than the cart's: unavailable, before any hold.
          const unavailableIn = (facts: Map<string, CopyFact>) =>
            cart.lines.filter((line) => {
              const fact = facts.get(line.listingId);
              return !fact || !fact.public || fact.storeId !== cart.storeId;
            });
          const before = await this.factsOf(tx, listingIds);
          const gone = unavailableIn(before);
          if (gone.length > 0) throw copiesUnavailable(gone.map((line) => line.listingId));

          const orderId = randomUUID();
          const held = await this.holds.reserveIn(tx, { holderRef: orderId, idempotencyKey, lines: cart.lines }, now);
          if (!held.ok) throw copiesUnavailable('unavailable' in held ? held.unavailable : listingIds);
          // Read again under the copies' locks (`reserveIn` holds them until commit): a price or a
          // shop changed meanwhile is the one the order copies (review round 1). Still another shop,
          // or no longer public: unavailable, and the holds roll back with the transaction.
          const facts = await this.factsOf(tx, listingIds);
          const changed = unavailableIn(facts);
          if (changed.length > 0) throw copiesUnavailable(changed.map((line) => line.listingId));

          const items = cart.lines.map((line) => {
            const fact = facts.get(line.listingId)!;
            return {
              listingId: line.listingId,
              quantity: line.quantity,
              unitPriceXaf: fact.priceXaf,
              title: fact.title,
              author: fact.author,
              editionLabel: fact.editionLabel,
              isbn: fact.isbn,
              condition: fact.condition,
              photoUrl: fact.photoUrl,
              storeName: fact.storeName,
              storeDistrict: fact.storeDistrict,
            };
          });
          const booksXaf = items.reduce((sum, item) => sum + item.unitPriceXaf * item.quantity, 0);
          const ref = await this.nextRef(tx, now);
          await tx.order.create({
            data: {
              id: orderId,
              ref,
              buyerId,
              storeId: cart.storeId,
              status: 'PENDING_PAYMENT',
              mode: 'CUSTOMER_PICKUP',
              booksXaf,
              deliveryFeeXaf: 0,
              totalXaf: booksXaf,
              holdExpiresAt: held.expiresAt,
              idempotencyKey,
              createdAt: now,
              items: { create: items },
              history: { create: { from: null, to: 'PENDING_PAYMENT', at: now, actorId: buyerId } },
            },
          });
          await this.cart.emptyIn(tx, buyerId);
          return { ref, created: true };
        }),
      crossed,
    );
  }

  /**
   * The next free ref: `nextval` in the transaction. A ref already taken (10 000 orders later, the
   * same day of another year) takes the next value, once; the unique index is the guard.
   */
  private async nextRef(tx: Prisma.TransactionClient, now: Date): Promise<string> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const [{ n }] = await tx.$queryRaw<[{ n: bigint }]>`SELECT nextval('order_ref_seq') AS "n"`;
      const ref = orderRef(now, n);
      if (!(await tx.order.findUnique({ where: { ref }, select: { id: true } }))) return ref;
    }
    throw new Error('Two order refs in a row were taken');
  }

  private async factsOf(tx: Prisma.TransactionClient, listingIds: string[]): Promise<Map<string, CopyFact>> {
    return new Map((await this.catalog.facts(listingIds, tx)).map((fact) => [fact.listingId, fact]));
  }

  private byKey(db: Prisma.TransactionClient, buyerId: string, idempotencyKey: string): Promise<OrderRow | null> {
    return db.order.findUnique({ where: { buyerId_idempotencyKey: { buyerId, idempotencyKey } }, select: ORDER_SELECT });
  }

  private async toDto(row: OrderRow): Promise<OrderDto> {
    const pickup = await shopPickup(this.prisma, row.storeId);
    const first = row.items[0];
    return {
      ref: row.ref,
      status: row.status,
      mode: row.mode,
      store: { slug: pickup?.slug ?? '', name: first?.storeName ?? '', district: first?.storeDistrict ?? '', address: pickup?.address ?? null },
      items: row.items.map(({ storeName: _name, storeDistrict: _district, ...item }) => item),
      booksXaf: row.booksXaf,
      deliveryFeeXaf: row.deliveryFeeXaf,
      totalXaf: row.totalXaf,
      holdExpiresAt: row.holdExpiresAt,
      createdAt: row.createdAt,
    };
  }
}
