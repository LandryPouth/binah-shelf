import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerException, type ThrottlerRequest } from '@nestjs/throttler';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppThrottlerGuard } from './app-throttler.guard.js';
import { PER_USER_LIMIT_NAMES } from './per-user-limits.js';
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

  it('one bucket per account and limit, shared by every route naming it', () => {
    const options = throttlerOptions();
    const cart = options.throttlers.find((t) => t.name === 'perUserCart')!;
    const put = { getClass: () => CartLike, getHandler: () => CartLike.prototype.cart } as unknown as ExecutionContext;
    const remove = { getClass: () => CartLike, getHandler: () => CartLike.prototype.other } as unknown as ExecutionContext;
    expect(cart.generateKey!(put, 'user:u1', 'perUserCart')).toBe(cart.generateKey!(remove, 'user:u1', 'perUserCart'));
    expect(cart.generateKey!(put, 'user:u1', 'perUserCart')).not.toBe(cart.generateKey!(put, 'user:u2', 'perUserCart'));
  });

  it('the limits the spec names, raised only by their variables', () => {
    const limits = Object.fromEntries(
      throttlerOptions().throttlers.map((t) => [t.name, [t.ttl, typeof t.limit === 'function' ? (t.limit as () => number)() : t.limit]]),
    );
    const saved = { ...process.env };
    try {
      for (const v of ['CART_ACCOUNT_LIMIT', 'ORDER_ACCOUNT_LIMIT_MINUTE', 'ORDER_ACCOUNT_LIMIT_HOUR', 'LISTING_ACCOUNT_LIMIT']) delete process.env[v];
      const fresh = Object.fromEntries(
        throttlerOptions().throttlers.map((t) => [t.name, [t.ttl, typeof t.limit === 'function' ? (t.limit as () => number)() : t.limit]]),
      );
      expect(fresh.perUserCart).toEqual([60_000, 30]);
      expect(fresh.perUserOrderMinute).toEqual([60_000, 5]);
      expect(fresh.perUserOrderHour).toEqual([3_600_000, 20]);
      expect(fresh.perUserListing).toEqual([60_000, 30]);
      process.env.CART_ACCOUNT_LIMIT = 'abc';
      expect((throttlerOptions().throttlers.find((t) => t.name === 'perUserCart')!.limit as () => number)()).toBe(30);
    } finally {
      process.env = saved;
    }
    expect(limits.default).toBeDefined();
  });
});
