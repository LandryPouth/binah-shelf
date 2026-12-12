import { Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerRequest } from '@nestjs/throttler';
import { PER_USER_LIMIT_NAMES } from './per-user-limits.js';

const PER_USER = new Set<string>(PER_USER_LIMIT_NAMES);

/**
 * The global guard (story 14-03, ported): counts every route by client address, before the
 * session is read. It leaves the per-user limits to `UserThrottlerGuard`, which runs after the
 * session guard: one office address shared by several sellers is not one account.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected override async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    if (PER_USER.has(requestProps.throttler.name ?? '')) return true;
    return super.handleRequest(requestProps);
  }
}
