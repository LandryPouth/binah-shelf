import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { PAYOUT_CANCEL_LIMIT, PAYOUT_CANCEL_MISS_LIMIT } from '../common/throttler/per-user-limits.js';

/**
 * The cancel's own limit, by account (story 08-05, review 2). A service and not the route's guard,
 * which counts before anything is read: here only a cancel that has a number to drop counts.
 * The ids with nothing to drop are counted apart (review 3), under a much higher ceiling.
 * In this process's memory, as every limit of 14-03.
 */
@Injectable()
export class PayoutCancelLimit {
  /** When each cancel counted stops counting, by account. */
  private readonly hits = new Map<string, number[]>();
  /** The same for the ids that had nothing to drop. */
  private readonly misses = new Map<string, number[]>();

  /** Takes a place for a cancel of `userId`, or throws 429. */
  take(userId: string, now: number = Date.now()): void {
    const live = this.live(this.hits, userId, now);
    if (live.length >= PAYOUT_CANCEL_LIMIT.limit()) throw this.tooMany('perUserPayoutCancel');
    this.hits.set(userId, [...live, now + PAYOUT_CANCEL_LIMIT.ttl]);
  }

  /** Counts an id that had nothing to drop. */
  miss(userId: string, now: number = Date.now()): void {
    this.misses.set(userId, [...this.live(this.misses, userId, now), now + PAYOUT_CANCEL_MISS_LIMIT.ttl]);
  }

  /** Whether the account reached the ceiling of those: its next cancel must name a number to drop. */
  missedOut(userId: string, now: number = Date.now()): boolean {
    return this.live(this.misses, userId, now).length >= PAYOUT_CANCEL_MISS_LIMIT.limit();
  }

  tooMany(limit: 'perUserPayoutCancel' | 'perUserPayoutCancelMiss'): ApiError {
    return new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED', 'Trop de requêtes : réessayez dans un instant.', { limit });
  }

  private live(counts: Map<string, number[]>, userId: string, now: number): number[] {
    for (const [key, untils] of counts) if (untils.every((until) => until <= now)) counts.delete(key);
    return (counts.get(userId) ?? []).filter((until) => until > now);
  }
}
