import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type CurrentPricing, Pricing } from './pricing.service.js';
import { exampleOf, type PricingExample, type Rates } from './service-fees.js';

/** The journal's code of a change of the rates. */
export const PRICING_CHANGED = 'PRICING_CHANGED';

/** The books of the example the guichet shows. */
export const EXAMPLE_BOOKS_XAF = 10_000;

/** How many changes the guichet lists. */
export const HISTORY_SIZE = 20;

/** One writer of the rates at a time, on every instance, to the end of its transaction. */
const LOCK_KEY = 'pricing-setting';

const SELECT = { id: true, position: true, commissionRateBps: true, providerFeeBps: true, buyerShareBps: true, reason: true, createdById: true, createdAt: true } as const;

export type PricingChange = Prisma.PricingSettingGetPayload<{ select: typeof SELECT }>;

/** The guichet's « Réglages »: the current rates, what they give on 10 000 F of books, the last changes. */
export type PricingState = { current: CurrentPricing; example: PricingExample; history: PricingChange[] };

export type PricingChangeOutcome = 'saved' | 'stale' | 'unchanged';

const ratesOf = ({ commissionRateBps, providerFeeBps, buyerShareBps }: Rates): Rates => ({ commissionRateBps, providerFeeBps, buyerShareBps });

/**
 * The owner's rates (story 08-12). `PricingSetting` is append-only: a change is a new row, its
 * `position` given under the lock, never an update of an old one. Orders are never touched.
 */
@Injectable()
export class PricingSettings {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly pricing: Pricing,
  ) {}

  /** Read in one query, so the current rates and the first line of the history never disagree. */
  async read(): Promise<PricingState> {
    const history = await this.prisma.pricingSetting.findMany({ orderBy: { position: 'desc' }, take: HISTORY_SIZE, select: SELECT });
    const current = this.pricing.setting(history[0]);
    return { current, example: exampleOf(EXAMPLE_BOOKS_XAF, current), history };
  }

  /**
   * Saves `rates` over the setting the form read (`basedOnId`, null for the env values) and journals
   * it, in one transaction under one lock: `stale` when another setting is current by now, `unchanged`
   * when the three rates are the current ones; nothing is written then.
   */
  change(actorId: string, { basedOnId, reason, ...input }: Rates & { reason: string; basedOnId: string | null }): Promise<PricingChangeOutcome> {
    const rates = ratesOf(input);
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${LOCK_KEY}))`;
      // Read after the lock: the change that held it is committed and seen.
      const current = this.pricing.setting((await tx.pricingSetting.findFirst({ orderBy: { position: 'desc' }, select: SELECT })) ?? undefined);
      if (current.id !== (basedOnId?.toLowerCase() ?? null)) return 'stale';
      const before = ratesOf(current);
      if (before.commissionRateBps === rates.commissionRateBps && before.providerFeeBps === rates.providerFeeBps && before.buyerShareBps === rates.buyerShareBps) return 'unchanged';
      const { id } = await tx.pricingSetting.create({ data: { position: current.position + 1, ...rates, reason, createdById: actorId }, select: { id: true } });
      await this.audit.record(tx, { actorId, action: PRICING_CHANGED, subjectType: 'PricingSetting', subjectId: id, reason, before, after: rates });
      return 'saved';
    });
  }
}
