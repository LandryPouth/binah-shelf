import { describe, expect, it } from 'vitest';
import type { Prisma } from '../../generated/prisma/client.js';
import { AccountDeletionHooks } from './account-deletion-hooks.js';

/** Stands for the deletion's transaction client: the hooks only pass it through. */
const tx = {} as Prisma.TransactionClient;

describe('AccountDeletionHooks', () => {
  it('runs every registered hook, in order, with the transaction and the user id', async () => {
    const hooks = new AccountDeletionHooks();
    const calls: string[] = [];
    hooks.register((client, userId) => {
      expect(client).toBe(tx);
      calls.push(`a:${userId}`);
      return Promise.resolve();
    });
    hooks.register((_client, userId) => {
      calls.push(`b:${userId}`);
      return Promise.resolve();
    });
    await hooks.run(tx, 'u1');
    expect(calls).toEqual(['a:u1', 'b:u1']);
  });

  it('a failing hook rejects the run and stops the next ones (the transaction then rolls back)', async () => {
    const hooks = new AccountDeletionHooks();
    const calls: string[] = [];
    hooks.register(() => Promise.reject(new Error('shelf down')));
    hooks.register(() => {
      calls.push('after');
      return Promise.resolve();
    });
    await expect(hooks.run(tx, 'u1')).rejects.toThrow('shelf down');
    expect(calls).toEqual([]);
  });

  it('no hook registered: nothing to do', async () => {
    await expect(new AccountDeletionHooks().run(tx, 'u1')).resolves.toBeUndefined();
  });
});
