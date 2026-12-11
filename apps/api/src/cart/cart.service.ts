import { HttpStatus, Injectable } from '@nestjs/common';
import { CatalogCopiesService, type CopyFact } from '../catalog/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import { lockActiveAccount } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockCart } from './cart-lock.js';
import type { CartDto } from './cart.dto.js';

const listingNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'LISTING_NOT_FOUND', 'Cet exemplaire est introuvable.');
const copyUnavailable = () => new ApiError(HttpStatus.CONFLICT, 'COPY_UNAVAILABLE', "Cet exemplaire n'est plus disponible en cette quantité.");
const otherShop = () =>
  new ApiError(
    HttpStatus.CONFLICT,
    'CART_OTHER_SHOP',
    "Votre panier contient déjà les livres d'une autre boutique. Une commande se passe auprès d'une seule boutique.",
  );
/** The shop paused its orders today (story 07-03): its storefront stays open, nobody adds its copies. */
const shopPaused = () =>
  new ApiError(HttpStatus.CONFLICT, 'SHOP_PAUSED', 'Cette boutique a mis ses commandes en pause : vous pourrez ajouter ce livre à sa réouverture.');
/** The account was deleted while the put was on its way: the same answer as a session gone. */
const accountGone = () => new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Vous devez être connecté.');

/** One line as `orders` reads it: a copy and how many. */
export type CartLine = { listingId: string; quantity: number };

/**
 * The reader's one-shop cart (story 07-01). Every method takes the session's user id and filters
 * on it; nothing here takes a user id from a request. Copies are read through `catalog/public`,
 * never the catalog's tables; the cart keeps no price (a line shows the copy's current one).
 */
@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogCopiesService,
  ) {}

  /** The reader's cart: its shop, its lines oldest first with their copy and available stock, and the books' total. */
  async read(userId: string): Promise<CartDto> {
    const cart = await this.prisma.cart.findUnique({
      where: { userId },
      select: { items: { select: { listingId: true, quantity: true }, orderBy: [{ addedAt: 'asc' }, { listingId: 'asc' }] } },
    });
    const lines = cart?.items ?? [];
    if (lines.length === 0) return { store: null, items: [], booksXaf: 0 };
    const ids = lines.map((line) => line.listingId);
    const [copies, facts] = await Promise.all([this.catalog.copies(ids), this.catalog.facts(ids)]);
    const copyById = new Map(copies.map((copy) => [copy.listingId, copy]));
    const factById = new Map(facts.map((fact) => [fact.listingId, fact]));
    const items = lines.flatMap((line) => {
      const copy = copyById.get(line.listingId);
      const fact = factById.get(line.listingId);
      if (!copy || !fact) return [];
      return [{ copy, quantity: line.quantity, available: fact.public ? fact.available : 0 }];
    });
    // The shop as a list names it: null when it is no longer approved (story 03-01, never named then).
    return {
      store: items.find((item) => item.copy.store !== null)?.copy.store ?? null,
      items,
      // Only what can still be ordered: a line no longer available (sold out, withdrawn, shop no
      // longer approved) stays listed, marked, but adds nothing to the total.
      booksXaf: items.reduce((sum, item) => (item.available > 0 ? sum + item.copy.priceXaf * item.quantity : sum), 0),
    };
  }

  /**
   * Sets the line of `listingId` to `quantity` copies, adding it if needed. Unknown copy (or a
   * draft): `LISTING_NOT_FOUND`; not public (withdrawn, shop not approved) or fewer available than
   * asked: `COPY_UNAVAILABLE`; a shop whose orders are paused today: `SHOP_PAUSED` (story 07-03,
   * a line already in the cart included, unless it is lowered: that reserves nothing more); another
   * shop than the cart's lines: `CART_OTHER_SHOP` (the drawer is story 07-02), unless none of those
   * lines is still available: then they go and this copy starts the cart, so a cart nobody can order
   * never blocks the reader. Under the account's then the cart's lock, so a put never crosses an order
   * being created from this cart.
   */
  async put(userId: string, listingId: string, quantity: number): Promise<void> {
    const fact = await this.factOf(listingId);
    // Not public first: a shop not approved is never named, so neither is its pause.
    if (!fact.public) throw copyUnavailable();
    const paused = (await this.catalog.pausedUntil(fact.storeId)) !== null;
    // During a pause, only lowering a line already in the cart (checked under the cart's lock).
    if (!paused && fact.available < quantity) throw copyUnavailable();
    try {
      await this.prisma.$transaction(async (tx) => {
        if (!(await lockActiveAccount(tx, userId))) throw accountGone();
        await lockCart(tx, userId);
        if (paused) {
          // Lowering reserves nothing more (review 07-03 P3); the same quantity, a raise or a new line is refused.
          const line = await tx.cartItem.findFirst({ where: { cart: { userId }, listingId }, select: { quantity: true } });
          if (!line || quantity >= line.quantity) throw shopPaused();
        }
        const cart = await tx.cart.findUnique({ where: { userId }, select: { id: true, storeId: true, _count: { select: { items: true } } } });
        if (cart && cart._count.items > 0 && cart.storeId !== fact.storeId) {
          // The same copy again is never « another shop »; any other line of another shop is.
          const onlyThis = cart._count.items === 1 && (await tx.cartItem.count({ where: { cartId: cart.id, listingId } })) === 1;
          if (!onlyThis) {
            const held = await tx.cartItem.findMany({ where: { cartId: cart.id }, select: { listingId: true } });
            const facts = await this.catalog.facts(held.map((line) => line.listingId));
            if (facts.some((line) => line.public && line.available > 0)) throw otherShop();
            await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
          }
        }
        const cartId = cart
          ? (await tx.cart.update({ where: { id: cart.id }, data: { storeId: fact.storeId }, select: { id: true } })).id
          : (await tx.cart.create({ data: { userId, storeId: fact.storeId }, select: { id: true } })).id;
        await tx.cartItem.upsert({
          where: { cartId_listingId: { cartId, listingId } },
          create: { cartId, listingId, quantity },
          update: { quantity },
        });
      });
    } catch (error) {
      // The copy deleted (a draft) between the read and the write.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') throw listingNotFound();
      throw error;
    }
  }

  /** The reader's lines inside the order's transaction `tx`, oldest first; the caller holds the cart's lock. */
  async linesIn(tx: Prisma.TransactionClient, userId: string): Promise<{ storeId: string; lines: CartLine[] } | null> {
    const cart = await tx.cart.findUnique({
      where: { userId },
      select: { storeId: true, items: { select: { listingId: true, quantity: true }, orderBy: [{ addedAt: 'asc' }, { listingId: 'asc' }] } },
    });
    return cart && cart.items.length > 0 ? { storeId: cart.storeId, lines: cart.items } : null;
  }

  /** Empties the reader's cart inside `tx` (the order's transaction, or the account's deletion). */
  async emptyIn(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.cart.deleteMany({ where: { userId } });
  }

  /** The account deletion's hook (`AccountDeletionHooks`): the cart goes, under the cart's lock. */
  async forgetReader(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await lockCart(tx, userId);
    await this.emptyIn(tx, userId);
  }

  private async factOf(listingId: string): Promise<CopyFact> {
    const [fact] = await this.catalog.facts([listingId]);
    if (!fact) throw listingNotFound();
    return fact;
  }
}
