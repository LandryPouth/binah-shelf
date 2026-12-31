import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { PAYOUT_CANCEL_LIMIT } from '../common/throttler/per-user-limits.js';

/**
 * The cancel's own limit, by account (story 08-05, review 2). A service and not the route's guard,
 * which counts before anything is read: here only a cancel that has a number to drop counts.
 * In this process's memory, as every limit of 14-03.
 */
@Injectable()
export class PayoutCancelLimit {
  /** When each cancel counted stops counting, by account. */
  private readonly hits = new Map<string, number[]>();

  /** Takes a place for a cancel of `userId`, or throws 429. */
  take(userId: string, now: number = Date.now()): void {
    for (const [key, untils] of this.hits) if (untils.every((until) => until <= now)) this.hits.delete(key);
    const live = (this.hits.get(userId) ?? []).filter((until) => until > now);
    if (live.length >= PAYOUT_CANCEL_LIMIT.limit())
      throw new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED', 'Trop de requêtes : réessayez dans un instant.', { limit: 'perUserPayoutCancel' });
    this.hits.set(userId, [...live, now + PAYOUT_CANCEL_LIMIT.ttl]);
  }
}
