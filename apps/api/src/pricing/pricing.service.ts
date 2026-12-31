import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { BUYER_SHARE_BPS_DEFAULT, commissionRateBps, providerFeeBps } from './pricing.config.js';
import type { Rates } from './service-fees.js';

/** The rates an order placed now is charged at. */
@Injectable()
export class Pricing {
  /** Read once: a bad `COMMISSION_RATE_BPS` or `PROVIDER_FEE_BPS` stops the API at start. */
  private readonly rates: Rates = { commissionRateBps: commissionRateBps(), providerFeeBps: providerFeeBps(), buyerShareBps: BUYER_SHARE_BPS_DEFAULT };

  /**
   * The rates now, read on the caller's client: an order reads them inside its own transaction
   * (story 08-12 reads them from the database there, with no change to the callers).
   */
  current(_db: Prisma.TransactionClient): Promise<Rates> {
    return Promise.resolve(this.rates);
  }
}
