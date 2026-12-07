import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { StockHolds } from './stock-holds.service.js';

/** The job's name in the scheduler, so a test can see it is registered. */
export const STOCK_HOLD_SWEEP_JOB = 'stock-hold-sweep';

/**
 * Every minute (story 05-02): the holds past their 15 minutes that nothing touched are expired, so
 * the seller's « Réservé » and the readers' availability catch up within a minute. Correctness never
 * waits on it: `reserve`, `convertToSale` and a correction expire a copy's overdue holds themselves.
 */
@Injectable()
export class StockHoldSweep {
  private readonly logger = new Logger(StockHoldSweep.name);

  constructor(private readonly holds: StockHolds) {}

  @Cron(CronExpression.EVERY_MINUTE, { name: STOCK_HOLD_SWEEP_JOB })
  async run(): Promise<void> {
    try {
      const ended = await this.holds.expireOverdue();
      if (ended > 0) this.logger.log(`Stock holds expired: ${ended}`);
    } catch (error) {
      // The next minute tries again; until then a touched copy still expires its own holds.
      this.logger.error(`Stock hold sweep failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}
