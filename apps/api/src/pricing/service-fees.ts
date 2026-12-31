/**
 * The one calculation of « Frais de service » (story 08-03, rules A1 and A2): commission and
 * provider's fee form one global rate on the books, never on delivery, split between the reader and
 * the shop. Whole CFA francs, half up, worked in integers: no floating point, no overflow. Pure:
 * the rates come from `Pricing`, and an order keeps its own (never recomputed).
 */

/** In basis points (1 000 = 10 %). `buyerShareBps`: the reader's part of the total fee (10 000 = all of it). */
export type Rates = { commissionRateBps: number; providerFeeBps: number; buyerShareBps: number };

/** An order's two fees: what the reader pays on top, and what the shop bears out of its price. */
export type ServiceFees = { buyerFeeXaf: number; shopFeeXaf: number };

const BPS = 10_000;

function whole(value: number, name: string, max: number = Number.MAX_SAFE_INTEGER): number {
  if (!Number.isInteger(value) || value < 0 || value > max) throw new RangeError(`${name} must be a whole number from 0 to ${max}, received ${value}`);
  return value;
}

/** `amount × numerator / denominator`, rounded half up; the product is exact whatever its size. */
function portion(amount: number, numerator: number, denominator: number): number {
  return Number((2n * BigInt(amount) * BigInt(numerator) + BigInt(denominator)) / (2n * BigInt(denominator)));
}

/** The fees of an order of `booksXaf`. The odd franc is the reader's. */
export function serviceFees({ booksXaf, rates }: { booksXaf: number; rates: Rates }): ServiceFees {
  whole(booksXaf, 'booksXaf');
  const rate = whole(rates.commissionRateBps, 'commissionRateBps', BPS) + whole(rates.providerFeeBps, 'providerFeeBps', BPS);
  const total = portion(booksXaf, rate, BPS);
  const buyerFeeXaf = portion(total, whole(rates.buyerShareBps, 'buyerShareBps', BPS), BPS);
  return { buyerFeeXaf, shopFeeXaf: total - buyerFeeXaf };
}

/** « Pour vous »: what the shop receives of an order, its books less its part of the fee, plus its delivery fee. */
export function shopShareXaf(order: { booksXaf: number; deliveryFeeXaf: number; shopFeeXaf: number }): number {
  return order.booksXaf + order.deliveryFeeXaf - order.shopFeeXaf;
}

/**
 * The shop's part of the total rate, in basis points, half up (story 08-12): what `/sell` and the
 * sellers' pages say. Above 0 whenever the shop bears any part; an order's fees are `serviceFees`'.
 */
export function shopRateBps({ commissionRateBps, providerFeeBps, buyerShareBps }: Rates): number {
  return portion(commissionRateBps + providerFeeBps, BPS - buyerShareBps, BPS);
}

/** What the rates give on `booksXaf` of books without delivery (the guichet's example, story 08-12). */
export type PricingExample = { booksXaf: number; readerPaysXaf: number; shopReceivesXaf: number; commissionXaf: number; providerFeeXaf: number };

/** The example, by `serviceFees` alone: the provider's part is what the total holds above the commission. */
export function exampleOf(booksXaf: number, rates: Rates): PricingExample {
  const { buyerFeeXaf, shopFeeXaf } = serviceFees({ booksXaf, rates });
  const commissionXaf = serviceFees({ booksXaf, rates: { ...rates, providerFeeBps: 0, buyerShareBps: BPS } }).buyerFeeXaf;
  return {
    booksXaf,
    readerPaysXaf: booksXaf + buyerFeeXaf,
    shopReceivesXaf: shopShareXaf({ booksXaf, deliveryFeeXaf: 0, shopFeeXaf }),
    commissionXaf,
    providerFeeXaf: buyerFeeXaf + shopFeeXaf - commissionXaf,
  };
}

/**
 * The part of each stored fee that goes with `refundedNow` F of books, `refundedBefore` F having been
 * refunded already (stories 08-04, 08-07: nobody else prorates). Counted on the running total, so
 * that once every book is refunded the parts sum to the stored fees, to the franc.
 */
export function refundedFees(order: { booksXaf: number } & ServiceFees, refundedBefore: number, refundedNow: number): ServiceFees {
  const booksXaf = whole(order.booksXaf, 'booksXaf');
  const before = whole(refundedBefore, 'refundedBefore', booksXaf);
  const after = before + whole(refundedNow, 'refundedNow', booksXaf - before);
  const part = (fee: number) => (booksXaf === 0 ? 0 : portion(fee, after, booksXaf) - portion(fee, before, booksXaf));
  return { buyerFeeXaf: part(order.buyerFeeXaf), shopFeeXaf: part(order.shopFeeXaf) };
}
