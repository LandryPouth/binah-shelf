import { HttpStatus, Injectable } from '@nestjs/common';
import { CatalogCopiesService, type CopyFact, type ListingCopyDto } from '../catalog/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import { lockActiveAccount } from '../identity/public/index.js';
import { Pricing, serviceFees } from '../pricing/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { lockCart } from './cart-lock.js';
import { CART_SUGGESTIONS_MAX, type CartDto, CartLineState } from './cart.dto.js';
import type { City } from '../generated/prisma/enums.js';

const listingNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'LISTING_NOT_FOUND', 'Cet exemplaire est introuvable.');
const copyUnavailable = () => new ApiError(HttpStatus.CONFLICT, 'COPY_UNAVAILABLE', "Cet exemplaire n'est plus disponible en cette quantité.");
/** More asked than the copy has available, though it has some: the line may hold `available`. */
const quantityUnavailable = (available: number) =>
  new ApiError(HttpStatus.CONFLICT, 'QUANTITY_UNAVAILABLE', `La boutique n'en a que ${available} pour l'instant.`, { available });
/**
 * The cart holds another shop's copies (story 07-02: the browser opens the conflict drawer).
 * `details.store` names the cart's shop, or is null when it is no longer approved (never named then).
 */
const otherShop = (store: { slug: string; name: string } | null) =>
  new ApiError(
    HttpStatus.CONFLICT,
    'CART_OTHER_SHOP',
    "Votre panier contient déjà les livres d'une autre boutique. Une commande se passe auprès d'une seule boutique.",
    { store },
  );

/** Thrown inside the put's transaction: the conflict, answered once the transaction is over. */
class OtherShopConflict extends Error {}

/** A line's state (story 07-02), from what the catalog says of its copy now. */
function lineState(copy: ListingCopyDto, quantity: number, available: number): CartLineState {
  if (copy.withdrawn || copy.store === null) return CartLineState.WITHDRAWN;
  if (available === 0) return CartLineState.SOLD_OUT;
  return quantity > available ? CartLineState.LOW : CartLineState.OK;
}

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
    private readonly pricing: Pricing,
  ) {}

  /**
   * The reader's cart: its shop with its city, its lines oldest first with their copy, available
   * stock and state, the books' total and its service fee now (story 08-03), the copies' count, and « Aussi chez » (story 07-02).
   */
  async read(userId: string): Promise<CartDto> {
    const cart = await this.prisma.cart.findUnique({
      where: { userId },
      select: { storeId: true, items: { select: { listingId: true, quantity: true }, orderBy: [{ addedAt: 'asc' }, { listingId: 'asc' }] } },
    });
    const lines = cart?.items ?? [];
    if (!cart || lines.length === 0) return { store: null, items: [], booksXaf: 0, serviceFeeXaf: 0, totalBeforeDeliveryXaf: 0, count: 0, suggestions: [] };
    const ids = lines.map((line) => line.listingId);
    const [copies, facts, suggestions] = await Promise.all([
      this.catalog.copies(ids),
      this.catalog.facts(ids),
      // A shop not approved has none (`shopSuggestions` reads approved shops only).
      this.catalog.shopSuggestions(cart.storeId, ids, CART_SUGGESTIONS_MAX),
    ]);
    const copyById = new Map(copies.map((copy) => [copy.listingId, copy]));
    const factById = new Map(facts.map((fact) => [fact.listingId, fact]));
    const items = lines.flatMap((line) => {
      const copy = copyById.get(line.listingId);
      const fact = factById.get(line.listingId);
      if (!copy || !fact) return [];
      const available = fact.public ? fact.available : 0;
      return [{ copy, quantity: line.quantity, available, state: lineState(copy, line.quantity, available) }];
    });
    // The shop as a list names it: null when it is no longer approved (story 03-01, never named then).
    const named = items.find((item) => item.copy.store !== null);
    const city = named ? (factById.get(named.copy.listingId)!.storeCity as City) : null;
    // Only what can still be ordered: a line no longer available (sold out, withdrawn, shop no
    // longer approved) stays listed, marked, but adds nothing to the total.
    const booksXaf = items.reduce((sum, item) => (item.available > 0 ? sum + item.copy.priceXaf * item.quantity : sum), 0);
    const { buyerFeeXaf } = serviceFees({ booksXaf, rates: await this.pricing.current(this.prisma) });
    return {
      store: named?.copy.store ? { ...named.copy.store, city: city! } : null,
      items,
      booksXaf,
      serviceFeeXaf: buyerFeeXaf,
      totalBeforeDeliveryXaf: booksXaf + buyerFeeXaf,
      count: items.reduce((sum, item) => sum + item.quantity, 0),
      suggestions: named ? suggestions : [],
    };
  }

  /**
   * The navigation's bag count (story 07-02): the copies of the lines `read` lists, so the bag and
   * `/cart` never disagree. A line whose copy went back to draft is left out, as `read` leaves it
   * (review 2), through the same `catalog.facts`; no suggestion is read.
   */
  async count(userId: string): Promise<number> {
    const lines = await this.prisma.cartItem.findMany({ where: { cart: { userId } }, select: { listingId: true, quantity: true } });
    if (lines.length === 0) return 0;
    const listed = new Set((await this.catalog.facts(lines.map((line) => line.listingId))).map((fact) => fact.listingId));
    return lines.reduce((sum, line) => (listed.has(line.listingId.toLowerCase()) ? sum + line.quantity : sum), 0);
  }

  /**
   * Removes the line of `listingId` (story 07-02), if any: idempotent. The last line gone, the
   * cart goes too, so it names no shop and any shop's copy can be added. Under the cart's lock.
   */
  async remove(userId: string, listingId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockCart(tx, userId);
      await tx.cartItem.deleteMany({ where: { listingId, cart: { userId } } });
      await tx.cart.deleteMany({ where: { userId, items: { none: {} } } });
    });
  }

  /** Empties the reader's cart (story 07-02, `DELETE /v1/cart`): idempotent, under the cart's lock. */
  async clear(userId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockCart(tx, userId);
      await this.emptyIn(tx, userId);
    });
  }

  /**
   * Sets the line of `listingId` to `quantity` copies, adding it if needed. Unknown copy (or a
   * draft): `LISTING_NOT_FOUND`; not public (withdrawn, shop not approved) or none available:
   * `COPY_UNAVAILABLE`; fewer available than asked: `QUANTITY_UNAVAILABLE` with `available`
   * (story 07-02); a shop whose orders are paused today: `SHOP_PAUSED` (story 07-03, a line already
   * in the cart included, unless it is lowered: that reserves nothing more); another shop than the
   * cart's lines: `CART_OTHER_SHOP`, naming the cart's shop,
   * unless `replace`, which empties that cart first in the same transaction (story 07-02's
   * drawer), or unless none of those lines is still available: then they go and this copy starts
   * the cart, so a cart nobody can order never blocks the reader (07-01). Under the account's then
   * the cart's lock, so a put never crosses an order being created from this cart, nor another
   * replace.
   */
  async put(userId: string, listingId: string, quantity: number, replace = false): Promise<void> {
    const fact = await this.factOf(listingId);
    // Not public first: a shop not approved is never named, so neither is its pause.
    if (!fact.public) throw copyUnavailable();
    const paused = (await this.catalog.pausedUntil(fact.storeId)) !== null;
    // During a pause, only lowering a line already in the cart (checked under the cart's lock).
    if (!paused) {
      if (fact.available === 0) throw copyUnavailable();
      if (fact.available < quantity) throw quantityUnavailable(fact.available);
    }
    let conflict: string | null = null;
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
          if (!onlyThis && !replace) {
            const held = await tx.cartItem.findMany({ where: { cartId: cart.id }, select: { listingId: true } });
            const facts = await this.catalog.facts(held.map((line) => line.listingId));
            if (facts.some((line) => line.public && line.available > 0)) {
              conflict = held[0]!.listingId;
              throw new OtherShopConflict();
            }
          }
          if (!onlyThis) await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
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
      if (error instanceof OtherShopConflict) throw otherShop(await this.shopOf(conflict!));
      // The copy deleted (a draft) between the read and the write.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') throw listingNotFound();
      throw error;
    }
  }

  /**
   * « Remettre dans le panier » (story 07-05): the lines of an ended order go back in the reader's
   * cart, each up to what its copy has available now, under `put`'s rules: one shop
   * (`CART_OTHER_SHOP` when the cart holds another shop's copies still available, otherwise those
   * go), a paused shop refused (`SHOP_PAUSED`). A line already in the cart is raised to the order's
   * quantity, never added twice. Answers the lines put back and the given lines that could not be
   * (copy deleted since, withdrawn, sold out, or of a shop no longer approved), as given, so the
   * caller can name each one. Nothing available: the cart is left as it was. Under the account's
   * then the cart's lock, as `put`.
   */
  async restore<Line extends { listingId: string | null; quantity: number }>(userId: string, lines: Line[]): Promise<{ added: CartLine[]; unavailable: Line[] }> {
    const ids = lines.flatMap((line) => (line.listingId ? [line.listingId] : []));
    const facts = new Map((await this.catalog.facts(ids)).map((fact) => [fact.listingId, fact]));
    const added: CartLine[] = [];
    const unavailable: Line[] = [];
    let storeId: string | null = null;
    for (const line of lines) {
      const fact = line.listingId ? facts.get(line.listingId) : undefined;
      if (!line.listingId || !fact || !fact.public || fact.available === 0) {
        unavailable.push(line);
        continue;
      }
      storeId = fact.storeId;
      added.push({ listingId: line.listingId, quantity: Math.min(line.quantity, fact.available) });
    }
    if (!storeId || added.length === 0) return { added: [], unavailable };
    if ((await this.catalog.pausedUntil(storeId)) !== null) throw shopPaused();
    let conflict: string | null = null;
    try {
      await this.prisma.$transaction(async (tx) => {
        if (!(await lockActiveAccount(tx, userId))) throw accountGone();
        await lockCart(tx, userId);
        const cart = await tx.cart.findUnique({ where: { userId }, select: { id: true, storeId: true, _count: { select: { items: true } } } });
        if (cart && cart._count.items > 0 && cart.storeId !== storeId) {
          const held = await tx.cartItem.findMany({ where: { cartId: cart.id }, select: { listingId: true } });
          const heldFacts = await this.catalog.facts(held.map((line) => line.listingId));
          if (heldFacts.some((line) => line.public && line.available > 0)) {
            conflict = held[0]!.listingId;
            throw new OtherShopConflict();
          }
          await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
        }
        const cartId = cart
          ? (await tx.cart.update({ where: { id: cart.id }, data: { storeId: storeId! }, select: { id: true } })).id
          : (await tx.cart.create({ data: { userId, storeId: storeId! }, select: { id: true } })).id;
        for (const line of added) {
          const current = await tx.cartItem.findUnique({ where: { cartId_listingId: { cartId, listingId: line.listingId } }, select: { quantity: true } });
          if (current && current.quantity >= line.quantity) continue;
          await tx.cartItem.upsert({
            where: { cartId_listingId: { cartId, listingId: line.listingId } },
            create: { cartId, listingId: line.listingId, quantity: line.quantity },
            update: { quantity: line.quantity },
          });
        }
      });
    } catch (error) {
      if (error instanceof OtherShopConflict) throw otherShop(await this.shopOf(conflict!));
      throw error;
    }
    return { added, unavailable };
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

  /** The shop of the copy `listingId` as a list names it: null when it is not approved. */
  private async shopOf(listingId: string): Promise<{ slug: string; name: string } | null> {
    const [copy] = await this.catalog.copies([listingId]);
    return copy?.store ? { slug: copy.store.slug, name: copy.store.name } : null;
  }

  private async factOf(listingId: string): Promise<CopyFact> {
    const [fact] = await this.catalog.facts([listingId]);
    if (!fact) throw listingNotFound();
    return fact;
  }
}
