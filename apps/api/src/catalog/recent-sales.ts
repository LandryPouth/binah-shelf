import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';

/**
 * What `orders` gives the catalog: a SQL fragment of the copies of the orders paid since a date,
 * rows `("listingId" uuid, "buyer" uuid)`. Embedded in the catalog's own time-limited read, so the
 * buyers never leave the database: only a count per book does (story 16-03).
 */
export type RecentSalesSource = (since: Date) => Prisma.Sql;

/** No sale: the fragment without a registered source (a test module without orders). */
const NO_SALE = Prisma.sql`SELECT NULL::uuid AS "listingId", NULL::uuid AS "buyer" WHERE FALSE`;

/**
 * The catalog reads which copies sold through this registry (story 16-03, « Les plus
 * demandés »): `catalog` may not depend on `orders` (domain-no-cart-orders), so `orders`
 * registers its source here at start-up, as modules do with `AccountDeletionHooks`. Without a
 * source, nothing has sold.
 */
@Injectable()
export class RecentSales {
  private source: RecentSalesSource | null = null;

  register(source: RecentSalesSource): void {
    this.source = source;
  }

  sql(since: Date): Prisma.Sql {
    return this.source ? this.source(since) : NO_SALE;
  }
}
