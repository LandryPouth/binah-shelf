import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { CartService, lockCart } from '../cart/public/index.js';
import { CatalogCopiesService } from '../catalog/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { onceMoreIfCrossed } from '../common/errors/crossed-transaction.js';
import { Prisma } from '../generated/prisma/client.js';
import { lockActiveAccount } from '../identity/public/index.js';
import { Pricing, serviceFees } from '../pricing/public/index.js';
import { StockHolds } from '../inventory/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { normalizeCameroonPhone } from '../common/phone/cameroon-phone.js';
import { checkoutOptions, type CheckoutDeliveryOptions, shopPickup, shopWhatsApp } from '../shops/public/index.js';
import { contactOpen } from './contact.js';
import { orderTimeline } from './order-timeline.js';
import { cartKeyOf, type PlaceOrderDto } from './checkout.dto.js';
import { optionsDto } from './checkout.service.js';
import { type NewAddress, ownAddress, type SavedAddress, saveAddress, touchAddress } from './delivery-addresses.js';
import { decideHandover, type HandoverChoice, type Recipient } from './handover-choice.js';
import { OrderExpiry } from './order-expiry.service.js';
import { orderRef } from './order-ref.js';
import type { OrderDto } from './orders.dto.js';
import { handoverCode } from './handover-code.js';
import { HANDOVER_LOCKS_MAX, HANDOVER_RENEWALS_MAX } from './handover-lock.js';
import { handoverCodeSecret } from './handover.config.js';
import { pickupWindow } from './pickup-window.js';
import { formatCalendarDay, formatPrice } from '../common/format.js';
import { removedCovers } from '../listings/public/index.js';

const cartEmpty = () => new ApiError(HttpStatus.CONFLICT, 'CART_EMPTY', 'Votre panier est vide.');
const copiesUnavailable = (listingIds: string[]) =>
  new ApiError(HttpStatus.CONFLICT, 'COPIES_UNAVAILABLE', "Un livre de votre panier n'est plus disponible en cette quantité.", { listingIds });
const orderNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'ORDER_NOT_FOUND', 'Cette commande est introuvable.');
const accountGone = () => new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Vous devez être connecté.');
const crossed = () => new ApiError(HttpStatus.CONFLICT, 'ORDER_CROSSED', 'Votre commande a croisé une autre opération. Réessayez.');
const shopPaused = (until: string) =>
  new ApiError(HttpStatus.CONFLICT, 'SHOP_PAUSED', `Cette boutique a mis ses commandes en pause jusqu’au ${formatCalendarDay('fr', until)}.`, { until });
const handoverChanged = (options: CheckoutDeliveryOptions) =>
  new ApiError(HttpStatus.CONFLICT, 'HANDOVER_CHANGED', 'Les modes de remise de la boutique ont changé. Vérifiez votre choix avant de payer.', { options: optionsDto(options) });
const cartChanged = (booksXaf: number) =>
  new ApiError(HttpStatus.CONFLICT, 'CART_CHANGED', `Votre panier a changé : ses livres font maintenant ${formatPrice('fr', booksXaf)}. Vérifiez vos livres et le total avant de payer.`, { booksXaf });
const serviceFeeChanged = (serviceFeeXaf: number) =>
  new ApiError(HttpStatus.CONFLICT, 'SERVICE_FEE_CHANGED', `Les frais de service ont changé : ils sont maintenant de ${formatPrice('fr', serviceFeeXaf)}. Vérifiez le total avant de payer.`, { serviceFeeXaf });
const badPhone = (field: string) =>
  new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Numéro camerounais attendu (6XX XX XX XX).', [{ field, rules: ['cameroonPhone'] }]);
const badChoice = (field: string, rule: string) =>
  new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Certaines informations envoyées sont invalides.', [{ field, rules: [rule] }]);
const tooManyPending = () =>
  new ApiError(HttpStatus.CONFLICT, 'TOO_MANY_PENDING_ORDERS', 'Vous avez déjà trop de commandes en attente de paiement. Payez-en une ou attendez la fin de sa réservation.');

/**
 * At most this many orders awaiting payment with live holds per reader (review of 07-01, round 1):
 * one account cannot keep a shop's stock held without end. The owner may revise it (plan Decisions).
 */
export const MAX_PENDING_ORDERS = 3;

const ORDER_SELECT = {
  id: true,
  handoverCodeGeneration: true,
  handoverCodeRenewals: true,
  handoverCodeLocks: true,
  paidAt: true,
  acceptedAt: true,
  readyAt: true,
  handedOverAt: true,
  handedOverByAdmin: true,
  ref: true,
  status: true,
  mode: true,
  storeId: true,
  booksXaf: true,
  deliveryFeeXaf: true,
  buyerFeeXaf: true,
  totalXaf: true,
  holdExpiresAt: true,
  createdAt: true,
  termsAcceptedAt: true,
  zoneLabel: true,
  delayLabel: true,
  delay: true,
  restOfCity: true,
  recipientName: true,
  recipientPhone: true,
  district: true,
  addressLine: true,
  landmark: true,
  pickupAddress: true,
  pickupSlot: true,
  pickupDay: true,
  pickupFrom: true,
  pickupTo: true,
  items: {
    select: {
      listingId: true,
      quantity: true,
      unitPriceXaf: true,
      title: true,
      author: true,
      editionLabel: true,
      isbn: true,
      language: true,
      condition: true,
      photoUrl: true,
      storeName: true,
      storeDistrict: true,
    },
    orderBy: [{ title: 'asc' }, { id: 'asc' }],
  },
  history: { select: { from: true, to: true, at: true }, orderBy: [{ at: 'asc' }, { id: 'asc' }] },
} as const satisfies Prisma.OrderSelect;

/**
 * The handover asked by `POST /v1/orders`, its shape checked and its phone normalised before any
 * read: a pickup (slot and recipient), or a delivery to a saved address or to a new one.
 */
export type OrderChoice = { booksXaf: number; serviceFeeXaf: number; cartKey: string } & (
  | { mode: 'CUSTOMER_PICKUP'; slot: string; feeXaf: number; recipient: Recipient }
  | { mode: 'SELLER_DELIVERY'; zoneId: string; feeXaf: number; addressId: string }
  | { mode: 'SELLER_DELIVERY'; zoneId: string; feeXaf: number; address: Omit<NewAddress, 'city'> }
);

/** The order's request: 400 VALIDATION_FAILED for a field its mode does not take or lacks, or a phone not from Cameroon. */
export function orderChoice(body: Omit<PlaceOrderDto, 'idempotencyKey' | 'acceptTerms'>): OrderChoice {
  const { mode, feeXaf, booksXaf, serviceFeeXaf, cartKey } = body;
  if (mode === 'CUSTOMER_PICKUP') {
    for (const field of ['zoneId', 'addressId', 'address'] as const) if (body[field] !== undefined) throw badChoice(field, 'notForPickup');
    if (!body.pickupSlot) throw badChoice('pickupSlot', 'isNotEmpty');
    if (!body.recipient) throw badChoice('recipient', 'isNotEmpty');
    const phone = normalizeCameroonPhone(body.recipient.phone);
    if (!phone) throw badPhone('recipient.phone');
    return { mode, slot: body.pickupSlot, feeXaf, booksXaf, serviceFeeXaf, cartKey, recipient: { name: body.recipient.name, phone } };
  }
  for (const field of ['pickupSlot', 'recipient'] as const) if (body[field] !== undefined) throw badChoice(field, 'notForDelivery');
  if (!body.zoneId) throw badChoice('zoneId', 'isNotEmpty');
  if (body.addressId && body.address) throw badChoice('address', 'oneOfAddressIdOrAddress');
  if (body.addressId) return { mode, zoneId: body.zoneId, feeXaf, booksXaf, serviceFeeXaf, cartKey, addressId: body.addressId };
  if (!body.address) throw badChoice('address', 'isNotEmpty');
  const { label, name, phone: typed, district, addressLine, landmark } = body.address;
  const phone = normalizeCameroonPhone(typed);
  if (!phone) throw badPhone('address.phone');
  return { mode, zoneId: body.zoneId, feeXaf, booksXaf, serviceFeeXaf, cartKey, address: { label: label ?? 'Maison', recipientName: name, phone, district, addressLine, landmark: landmark ?? null } };
}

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
  /** Read once, as the shop's side reads it (story 09-01). Never logged. */
  private readonly codeKey = handoverCodeSecret();

  constructor(
    private readonly prisma: PrismaService,
    private readonly cart: CartService,
    private readonly catalog: CatalogCopiesService,
    private readonly holds: StockHolds,
    private readonly expiry: OrderExpiry,
    private readonly pricing: Pricing,
  ) {}

  /**
   * Creates the order of the reader's cart: `created` (201) or, for a key already used by this
   * reader, the order it made (`repeat`, 200). Empty cart: `CART_EMPTY`; a copy no longer
   * available in its quantity: `COPIES_UNAVAILABLE` naming them, nothing written, the cart kept.
   */
  async create(buyerId: string, idempotencyKey: string, choice: OrderChoice, now: Date = new Date()): Promise<{ outcome: 'created' | 'repeat'; order: OrderDto }> {
    const made = await this.byKey(this.prisma, buyerId, idempotencyKey);
    if (made) return { outcome: 'repeat', order: await this.toDto(made) };
    let attempt: { ref: string; created: boolean };
    try {
      attempt = await this.createOnce(buyerId, idempotencyKey, choice, now);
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

  /**
   * The buyer's own order of reference `ref`; another reader's, or none: `ORDER_NOT_FOUND`. An
   * unpaid order past its time is expired first (story 07-05), so it is never read as payable.
   */
  async read(buyerId: string, ref: string, now: Date = new Date()): Promise<OrderDto> {
    const found = await this.prisma.order.findFirst({ where: { ref, buyerId }, select: { id: true, status: true, holdExpiresAt: true } });
    if (!found) throw orderNotFound();
    if (found.status === 'PENDING_PAYMENT' && found.holdExpiresAt <= now) await this.prisma.$transaction((tx) => this.expiry.expireIn(tx, found, now));
    return this.toDto(await this.prisma.order.findUniqueOrThrow({ where: { id: found.id }, select: ORDER_SELECT }));
  }

  /**
   * One transaction: the account held live, the cart's lock (so two tabs order one after the
   * other), the key read again under it, the cart's lines and their facts, the holds
   * (`reserveIn`, `holderRef` = the new order's id), the order, its items and first history row,
   * then the cart emptied. Story 07-04: the shop's pause and the handover choice are checked
   * against the shop's options read in the same transaction, before any hold; a new address is
   * saved with the order. Story 08-03: the rates are read and the fees computed here, and kept on the order. Run once more if Postgres broke a deadlock against it.
   */
  private createOnce(buyerId: string, idempotencyKey: string, choice: OrderChoice, now: Date): Promise<{ ref: string; created: boolean }> {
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
          // The shop's options now (null: no longer approved, its copies are unavailable below).
          const options = await checkoutOptions(tx, cart.storeId, now);
          if (options?.paused) throw shopPaused(options.paused.until);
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

          if (!options) throw copiesUnavailable(listingIds);
          const address = 'addressId' in choice ? await ownAddress(tx, buyerId, choice.addressId) : null;
          const decided = decideHandover(options, this.handoverOf(choice, options, address), now);
          if (!decided.ok) throw handoverChanged(options);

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
              language: fact.language,
              condition: fact.condition,
              photoUrl: fact.photoUrl,
              storeName: fact.storeName,
              storeDistrict: fact.storeDistrict,
            };
          });
          const booksXaf = items.reduce((sum, item) => sum + item.unitPriceXaf * item.quantity, 0);
          // The total the page showed, against the prices read under the copies' locks: a line or a
          // price changed since is refused, and the holds roll back with the transaction (review
          // round 1, P2): « Payer N F » never commits to another amount. The lines are checked too
          // (review round 2): a book swapped for another at the same total is not what the page listed.
          // Story 15-15: nor is a language corrected since, compared as the order is about to keep it
          // (the same facts); a page opened before 15-15 names no language and is compared without.
          const listed = cart.lines.map((line) => ({ ...line, language: facts.get(line.listingId)!.language }));
          if (booksXaf !== choice.booksXaf || (choice.cartKey !== cartKeyOf(listed) && choice.cartKey !== cartKeyOf(cart.lines))) throw cartChanged(booksXaf);
          // Story 08-03: the rates of now, kept on the order (rule A2). Another fee for the reader than
          // the one the page showed is refused, and the holds roll back the same way.
          const rates = await this.pricing.current(tx);
          const fees = serviceFees({ booksXaf, rates });
          if (fees.buyerFeeXaf !== choice.serviceFeeXaf) throw serviceFeeChanged(fees.buyerFeeXaf);
          // The address the order uses: a saved one comes first next time; a new one is saved now.
          let used: SavedAddress | null = address;
          if (address) await touchAddress(tx, address.id, now);
          if ('address' in choice) used = await saveAddress(tx, buyerId, { ...choice.address, city: this.zoneCity(choice, options) }, now);
          const ref = await this.nextRef(tx, now);
          await tx.order.create({
            data: {
              id: orderId,
              ref,
              buyerId,
              storeId: cart.storeId,
              status: 'PENDING_PAYMENT',
              mode: decided.mode,
              booksXaf,
              deliveryFeeXaf: decided.feeXaf,
              ...rates,
              ...fees,
              totalXaf: booksXaf + decided.feeXaf + fees.buyerFeeXaf,
              ...decided.snapshot,
              recipientPhoneVerified: used?.phoneVerifiedAt != null,
              termsAcceptedAt: now,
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

  /** The city of the zone `choice` names: a new address is in its zone's city. */
  private zoneCity(choice: Extract<OrderChoice, { zoneId: string }>, options: CheckoutDeliveryOptions) {
    return options.zones.find((zone) => zone.id === choice.zoneId)?.city ?? options.pickup.city;
  }

  /** The choice as `decideHandover` reads it; a saved address not the reader's (or gone) is a stale choice. */
  private handoverOf(choice: OrderChoice, options: CheckoutDeliveryOptions, address: SavedAddress | null): HandoverChoice {
    if (choice.mode === 'CUSTOMER_PICKUP') return choice;
    if ('addressId' in choice) {
      if (!address) throw handoverChanged(options);
      return {
        mode: choice.mode,
        zoneId: choice.zoneId,
        feeXaf: choice.feeXaf,
        recipient: { name: address.recipientName, phone: address.phone },
        place: { city: address.city, district: address.district, addressLine: address.addressLine, landmark: address.landmark },
      };
    }
    const { recipientName, phone, district, addressLine, landmark } = choice.address;
    return {
      mode: choice.mode,
      zoneId: choice.zoneId,
      feeXaf: choice.feeXaf,
      recipient: { name: recipientName, phone },
      place: { city: this.zoneCity(choice, options), district, addressLine, landmark },
    };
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
    const [pickup, removed] = await Promise.all([shopPickup(this.prisma, row.storeId), removedCovers(this.prisma, row.items.map((item) => item.photoUrl))]);
    // Story 11-08: the shop's number only from « Accepter » on (`contactOpen`, the one rule).
    const whatsapp = contactOpen(row.status) ? await shopWhatsApp(this.prisma, row.storeId) : null;
    const first = row.items[0];
    const ready = row.status === 'READY_FOR_HANDOVER';
    return {
      ref: row.ref,
      status: row.status,
      mode: row.mode,
      store: { slug: pickup?.slug ?? '', name: first?.storeName ?? '', district: first?.storeDistrict ?? '', address: pickup?.address ?? null },
      items: row.items.map(({ storeName: _name, storeDistrict: _district, ...item }) => ({ ...item, photoUrl: item.photoUrl && removed.has(item.photoUrl) ? null : item.photoUrl })),
      booksXaf: row.booksXaf,
      deliveryFeeXaf: row.deliveryFeeXaf,
      serviceFeeXaf: row.buyerFeeXaf,
      totalXaf: row.totalXaf,
      holdExpiresAt: row.holdExpiresAt,
      createdAt: row.createdAt,
      // The reader's own order: their recipient and address.
      handover: row.termsAcceptedAt
        ? {
            zoneLabel: row.zoneLabel,
            delayLabel: row.delayLabel,
            recipientName: row.recipientName ?? '',
            recipientPhone: row.recipientPhone ?? '',
            district: row.district,
            addressLine: row.addressLine,
            landmark: row.landmark,
            pickupAddress: row.pickupAddress,
            pickupSlot: row.pickupSlot,
            delay: row.delay,
            restOfCity: row.restOfCity,
            pickupWindow: pickupWindow(row),
          }
        : null,
      history: row.history,
      contact: whatsapp ? { whatsapp } : null,
      // Story 09-01: every read here is the buyer's own (keyed on the session), so the code only
      // ever reaches its reader, and only while the parcel waits for them.
      handoverCode: ready ? handoverCode(this.codeKey, row.id, row.handoverCodeGeneration) : null,
      // Story 09-03: how many new codes the reader may still ask, whether the shop's tries blocked
      // this one (« demandez un nouveau code »), and whether the owner confirmed the handover.
      handoverCodeRenewalsLeft: ready ? HANDOVER_RENEWALS_MAX - row.handoverCodeRenewals : null,
      handoverBlocked: ready && row.handoverCodeLocks >= HANDOVER_LOCKS_MAX,
      handedOverAt: row.handedOverAt,
      handedOverByAdmin: row.handedOverByAdmin,
      timeline: orderTimeline(row, row.history),
    };
  }
}
