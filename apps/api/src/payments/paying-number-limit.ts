import { HttpStatus, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { ApiError } from '../common/errors/api-error.js';
import { PAYING_NUMBER_ACCOUNT_LIMIT, PAYING_NUMBER_LIMIT } from '../common/throttler/per-user-limits.js';

/**
 * How often one number is asked to pay (story 08-01): so many times an hour whatever the account,
 * fewer from one account, so a stranger typing somebody's number cannot use up what its owner has
 * left. Only what reaches the provider counts: the caller gives its place back when it sends nothing.
 * In this process's memory, as every limit of 14-03; the keys are hashes, never the number.
 */
@Injectable()
export class PayingNumberLimit {
  /** When each request counted stops counting, by key. */
  private readonly hits = new Map<string, number[]>();

  /** Takes a place for a request to `msisdn`, or throws 429. Answers how to give it back. */
  take(userId: string, msisdn: string, now: number = Date.now()): () => void {
    this.prune(now);
    const number = createHash('sha256').update(`paying-number-${msisdn}`).digest('hex');
    const places = [
      { key: number, limit: PAYING_NUMBER_LIMIT.limit() },
      { key: `${number}:${userId}`, limit: PAYING_NUMBER_ACCOUNT_LIMIT },
    ];
    if (places.some(({ key, limit }) => (this.hits.get(key)?.length ?? 0) >= limit))
      throw new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED', 'Ce numéro a reçu trop de demandes de paiement : payez avec un autre numéro, ou repassez commande plus tard.', { limit: 'payingNumber' });
    const until = now + PAYING_NUMBER_LIMIT.ttl;
    for (const { key } of places) this.hits.set(key, [...(this.hits.get(key) ?? []), until]);
    return () => {
      for (const { key } of places) {
        const hits = this.hits.get(key);
        const mine = hits?.indexOf(until) ?? -1;
        if (hits && mine >= 0) hits.splice(mine, 1);
      }
    };
  }

  private prune(now: number): void {
    for (const [key, hits] of this.hits) {
      const live = hits.filter((until) => until > now);
      if (live.length > 0) this.hits.set(key, live);
      else this.hits.delete(key);
    }
  }
}
