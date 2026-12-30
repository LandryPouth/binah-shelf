import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerException, type ThrottlerRequest } from '@nestjs/throttler';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppThrottlerGuard } from './app-throttler.guard.js';
import { ignoredLimitOverrides, limitFrom, PAYING_NUMBER_ACCOUNT_LIMIT, PAYING_NUMBER_LIMIT, PER_USER_LIMIT_NAMES, PER_USER_LIMIT_VARIABLES } from './per-user-limits.js';
import { perUserTracker, throttlerOptions } from './throttler-options.js';
import { PER_USER_THROTTLERS_KEY, UserThrottlerGuard } from './user-throttler.guard.js';

type GuardInternals = {
  handleRequest(props: ThrottlerRequest): Promise<boolean>;
  throwThrottlingException(context: ExecutionContext, detail: { timeToBlockExpire: number }): Promise<void>;
};
const internals = (guard: object) => guard as unknown as GuardInternals;

class CartLike {
  cart() {}
  other() {}
}
Reflect.defineMetadata(PER_USER_THROTTLERS_KEY, ['perUserCart'], CartLike.prototype.cart);

const contextFor = (handler: () => void, res: { setHeader: (n: string, v: unknown) => void } = { setHeader: () => {} }) =>
  ({
    getHandler: () => handler,
    getClass: () => CartLike,
    switchToHttp: () => ({ getRequest: () => ({}), getResponse: () => res }),
  }) as unknown as ExecutionContext;

const props = (name: string, handler: () => void) =>
  ({ throttler: { name }, context: contextFor(handler) }) as unknown as ThrottlerRequest;

function userGuard(): UserThrottlerGuard {
  const guard = Object.create(UserThrottlerGuard.prototype) as UserThrottlerGuard;
  (guard as unknown as { reflector: Reflector }).reflector = new Reflector();
  // The module options the parent reads to word its refusal (none set: its default message).
  (guard as unknown as { options: object }).options = {};
  return guard;
}

describe('per-user limits (story 14-03, ported)', () => {
  let parentHandle: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    parentHandle = vi
      .spyOn(ThrottlerGuard.prototype as unknown as GuardInternals, 'handleRequest')
      .mockResolvedValue(true);
  });
  afterEach(() => vi.restoreAllMocks());

  it('counts by the signed-in account, never by the address', () => {
    expect(perUserTracker({ user: { id: 'u1' }, headers: { 'x-binah-client-ip': '1.2.3.4' } })).toBe('user:u1');
    expect(perUserTracker({ user: { id: 'u1' }, socket: { remoteAddress: '5.6.7.8' } })).toBe('user:u1');
  });

  it('with no account (a route without the session guard), falls back to the address', () => {
    expect(perUserTracker({ socket: { remoteAddress: '5.6.7.8' } })).toBe('ip:5.6.7.8');
  });

  it('the per-user guard counts only the limits its route names', async () => {
    const guard = userGuard();
    await internals(guard).handleRequest(props('default', CartLike.prototype.cart));
    await internals(guard).handleRequest(props('perUserOrderMinute', CartLike.prototype.cart));
    await internals(guard).handleRequest(props('perUserCart', CartLike.prototype.other));
    expect(parentHandle).not.toHaveBeenCalled();
    await internals(guard).handleRequest(props('perUserCart', CartLike.prototype.cart));
    expect(parentHandle).toHaveBeenCalledTimes(1);
  });

  it('the global per-address guard ignores every per-user limit', async () => {
    const guard = Object.create(AppThrottlerGuard.prototype) as AppThrottlerGuard;
    for (const name of PER_USER_LIMIT_NAMES)
      await internals(guard).handleRequest(props(name, CartLike.prototype.cart));
    expect(parentHandle).not.toHaveBeenCalled();
    await internals(guard).handleRequest(props('default', CartLike.prototype.cart));
    expect(parentHandle).toHaveBeenCalledTimes(1);
  });

  it('a refusal names when to retry in Retry-After, as the error envelope’s 429', async () => {
    const headers: Record<string, unknown> = {};
    const context = contextFor(CartLike.prototype.cart, { setHeader: (n, v) => (headers[n] = v) });
    await expect(internals(userGuard()).throwThrottlingException(context, { timeToBlockExpire: 42 })).rejects.toBeInstanceOf(
      ThrottlerException,
    );
    expect(headers['Retry-After']).toBe(42);
  });

  it('a per-account refusal names its limit in details, so a client tells it from the per-address 429', async () => {
    parentHandle.mockRejectedValueOnce(new ThrottlerException());
    const refused = internals(userGuard()).handleRequest(props('perUserCart', CartLike.prototype.cart));
    await expect(refused).rejects.toMatchObject({ code: 'RATE_LIMITED', details: { limit: 'perUserCart' } });
    await expect(refused).rejects.toHaveProperty('status', 429);
  });

  it('one bucket per account and limit, shared by every route naming it', () => {
    const options = throttlerOptions();
    const cart = options.throttlers.find((t) => t.name === 'perUserCart')!;
    const put = { getClass: () => CartLike, getHandler: () => CartLike.prototype.cart } as unknown as ExecutionContext;
    const remove = { getClass: () => CartLike, getHandler: () => CartLike.prototype.other } as unknown as ExecutionContext;
    expect(cart.generateKey!(put, 'user:u1', 'perUserCart')).toBe(cart.generateKey!(remove, 'user:u1', 'perUserCart'));
    expect(cart.generateKey!(put, 'user:u1', 'perUserCart')).not.toBe(cart.generateKey!(put, 'user:u2', 'perUserCart'));
  });

  it('the limits the spec names, raised only by their variables', () => {
    const saved = Object.fromEntries(PER_USER_LIMIT_VARIABLES.map((v) => [v, process.env[v]]));
    const limitOf = (name: string) => {
      const t = throttlerOptions().throttlers.find((x) => x.name === name)!;
      return [t.ttl, typeof t.limit === 'function' ? (t.limit as () => number)() : t.limit];
    };
    try {
      for (const v of PER_USER_LIMIT_VARIABLES) delete process.env[v];
      expect(limitOf('perUserCart')).toEqual([60_000, 30]);
      expect(limitOf('perUserOrderMinute')).toEqual([60_000, 5]);
      expect(limitOf('perUserOrderHour')).toEqual([3_600_000, 20]);
      expect(limitOf('perUserListing')).toEqual([60_000, 30]);
      expect(limitOf('perUserRequest')).toEqual([60_000, 10]);
      expect(limitOf('perUserRequestReport')).toEqual([60_000, 10]);
      expect(limitOf('perUserCoverLookup')).toEqual([60_000, 10]);
      // Story 15-08: the studio's polling of a cover being fetched, and its held image: 30 a minute.
      expect(limitOf('perUserCoverState')).toEqual([60_000, 30]);
      // Story 15-07: the lookup by ISBN, 10 a minute; « Signaler une erreur », 10 a day.
      expect(limitOf('perUserIsbnLookup')).toEqual([60_000, 10]);
      expect(limitOf('perUserFactsReport')).toEqual([86_400_000, 10]);
      // Story 15-09: the ISBN completing as the seller types, 120 a minute.
      expect(limitOf('perUserIsbnPrefix')).toEqual([60_000, 120]);
      expect(limitOf('perUserHandover')).toEqual([60_000, 20]);
      // Story 09-04: a dispute's writes, 20 an hour per account.
      expect(limitOf('perUserDispute')).toEqual([3_600_000, 20]);
      // Story 08-01: payments, 10 an hour per account and 5 an hour to one number.
      expect(limitOf('perUserPayment')).toEqual([3_600_000, 10]);
      expect([PAYING_NUMBER_LIMIT.ttl, PAYING_NUMBER_LIMIT.limit()]).toEqual([3_600_000, 5]);
      // Review 08-01 round 2: one account never uses all of a number's requests.
      expect(PAYING_NUMBER_ACCOUNT_LIMIT).toBe(3);
      process.env.CART_ACCOUNT_LIMIT = 'abc';
      expect(limitOf('perUserCart')).toEqual([60_000, 30]);
    } finally {
      for (const [v, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[v];
        else process.env[v] = value;
      }
    }
  });

  it('in production a raising variable is ignored, and named once at startup (review 1)', () => {
    const production = { NODE_ENV: 'production', CART_ACCOUNT_LIMIT: '1000', ORDER_ACCOUNT_LIMIT_HOUR: '5000' };
    expect(limitFrom('CART_ACCOUNT_LIMIT', 30, production)).toBe(30);
    expect(limitFrom('ORDER_ACCOUNT_LIMIT_HOUR', 20, production)).toBe(20);
    expect(ignoredLimitOverrides(production)).toEqual(['CART_ACCOUNT_LIMIT', 'ORDER_ACCOUNT_LIMIT_HOUR']);
    const test = { NODE_ENV: 'test', CART_ACCOUNT_LIMIT: '1000' };
    expect(limitFrom('CART_ACCOUNT_LIMIT', 30, test)).toBe(1000);
    expect(ignoredLimitOverrides(test)).toEqual([]);
    expect(ignoredLimitOverrides({ NODE_ENV: 'production' })).toEqual([]);
  });

  it('with NODE_ENV unset a raising variable is ignored and named, as in production (review 2)', () => {
    const unset = { CART_ACCOUNT_LIMIT: '1000' };
    expect(limitFrom('CART_ACCOUNT_LIMIT', 30, unset)).toBe(30);
    expect(ignoredLimitOverrides(unset)).toEqual(['CART_ACCOUNT_LIMIT']);
    const development = { NODE_ENV: 'development', CART_ACCOUNT_LIMIT: '1000' };
    expect(limitFrom('CART_ACCOUNT_LIMIT', 30, development)).toBe(1000);
    expect(ignoredLimitOverrides(development)).toEqual([]);
    expect(limitFrom('CART_ACCOUNT_LIMIT', 30, { NODE_ENV: 'staging', CART_ACCOUNT_LIMIT: '1000' })).toBe(30);
  });
});
