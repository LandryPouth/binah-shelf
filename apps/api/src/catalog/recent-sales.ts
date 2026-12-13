import { Injectable } from '@nestjs/common';

/**
 * A copy sold in a paid order: the listing and an opaque key of its buyer, so the catalog can
 * count distinct buyers per book. The key never leaves the catalog's count (story 16-03).
 */
export type RecentSale = { listingId: string; buyer: string };

/** What `orders` gives the catalog: the copies of the orders paid since a date. */
export type RecentSalesSource = (since: Date) => Promise<RecentSale[]>;

/**
 * The catalog reads which copies sold through this registry (story 16-03, « Les plus
 * demandés »): `catalog` may not depend on `orders` (domain-no-cart-orders), so `orders`
 * registers its source here at start-up, as modules do with `AccountDeletionHooks`. Without a
 * source (a test module without orders), nothing has sold.
 */
@Injectable()
export class RecentSales {
  private source: RecentSalesSource | null = null;

  register(source: RecentSalesSource): void {
    this.source = source;
  }

  read(since: Date): Promise<RecentSale[]> {
    return this.source ? this.source(since) : Promise.resolve([]);
  }
}
