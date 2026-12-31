import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { BUYER_SHARE_BPS_DEFAULT, commissionRateBps, providerFeeBps } from './pricing.config.js';
import type { Rates } from './service-fees.js';

/** The rates now: the three come from one row, or from the env (`id` null) while no change was saved. */
export type CurrentPricing = Rates & { id: string | null; position: number; createdAt: Date | null };

/** The rates an order placed now is charged at. */
@Injectable()
export class Pricing {
  /** Read once, even once a change is saved: a bad `COMMISSION_RATE_BPS` or `PROVIDER_FEE_BPS` stops the API at start. */
  private readonly defaults: Rates = { commissionRateBps: commissionRateBps(), providerFeeBps: providerFeeBps(), buyerShareBps: BUYER_SHARE_BPS_DEFAULT };

  /**
   * The rates now, read on the caller's client: an order reads them inside its own transaction. No
   * cache: a change saved by the owner (story 08-12) is read by the next call, on every instance.
   */
  async current(db: Prisma.TransactionClient): Promise<Rates> {
    const row = await db.pricingSetting.findFirst({ orderBy: { position: 'desc' }, select: { commissionRateBps: true, providerFeeBps: true, buyerShareBps: true } });
    return row ?? this.defaults;
  }

  /** `row` as the current setting; none: the env values, as « Par défaut ». */
  setting(row: CurrentPricing | undefined): CurrentPricing {
    return row ?? { ...this.defaults, id: null, position: 0, createdAt: null };
  }
}
