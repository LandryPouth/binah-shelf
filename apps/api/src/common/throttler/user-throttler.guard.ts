import { applyDecorators, type ExecutionContext, HttpStatus, Injectable, SetMetadata, UseGuards } from '@nestjs/common';
import { ThrottlerException, ThrottlerGuard, type ThrottlerLimitDetail, type ThrottlerRequest } from '@nestjs/throttler';
import { ApiError } from '../errors/api-error.js';
import type { PerUserLimitName } from './per-user-limits.js';

export const PER_USER_THROTTLERS_KEY = 'binah:perUserThrottlers';

/**
 * Counts the per-user limits a route names (story 14-03, ported): by the signed-in account, so an
 * account changing address gets no more tries. Applied by `@PerUserLimit(...)`, which puts it
 * after the session guard (a controller's guards run before a method's): a signed-out request is
 * a 401 first, counted by address only. The per-address limits are the global guard's.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected override async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    const { context, throttler } = requestProps;
    const named = this.reflector.getAllAndOverride<string[] | undefined>(PER_USER_THROTTLERS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!throttler.name || !named?.includes(throttler.name)) return true;
    try {
      return await super.handleRequest(requestProps);
    } catch (refusal) {
      if (!(refusal instanceof ThrottlerException)) throw refusal;
      // Names the per-account limit (`details.limit`), so a client tells it from the per-address
      // 429 of the global guard: the web shows « 5 idées par jour » only for `perUserIdea` (review 10-01).
      throw new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED', 'Trop de requêtes : réessayez dans un instant.', {
        limit: throttler.name,
      });
    }
  }

  /** 429 in the error envelope (`RATE_LIMITED`), with the seconds to wait. */
  protected override async throwThrottlingException(context: ExecutionContext, detail: ThrottlerLimitDetail): Promise<void> {
    const res = context.switchToHttp().getResponse<{ setHeader?: (name: string, value: unknown) => void; header?: (name: string, value: unknown) => void }>();
    if (typeof res.header === 'function') res.header('Retry-After', detail.timeToBlockExpire);
    else res.setHeader?.('Retry-After', detail.timeToBlockExpire);
    return super.throwThrottlingException(context, detail);
  }
}

/**
 * Puts a route under per-user limits (per-user-limits.ts). Must sit on a method of a controller
 * whose session guard is set on the class (`@UseGuards(JwtAuthGuard)` or `@Roles(...)`).
 */
export function PerUserLimit(...names: [PerUserLimitName, ...PerUserLimitName[]]) {
  return applyDecorators(SetMetadata(PER_USER_THROTTLERS_KEY, names), UseGuards(UserThrottlerGuard));
}
