import { Injectable, Module } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';

/** What a module removes of its own when an account is deleted, inside identity's transaction. */
export type AccountDeletionHook = (tx: Prisma.TransactionClient, userId: string) => Promise<void>;

/**
 * Deleting an account anonymises the user row (02-06), so no foreign-key cascade fires: a
 * module that keeps rows per reader registers here what it removes. Identity runs every hook
 * inside the deletion's own transaction, so a hook that fails rolls the whole deletion back.
 * Identity never imports those modules, and no module writes another module's tables: each
 * hook deletes its own module's rows only.
 *
 * ```ts
 * @Module({ imports: [AccountDeletionHooksModule], providers: [ShelfService] })
 * export class ShelfModule implements OnModuleInit {
 *   constructor(private readonly hooks: AccountDeletionHooks, private readonly shelf: ShelfService) {}
 *   onModuleInit() {
 *     this.hooks.register((tx, userId) => this.shelf.forgetReader(tx, userId));
 *   }
 * }
 * ```
 */
@Injectable()
export class AccountDeletionHooks {
  private readonly hooks: AccountDeletionHook[] = [];

  register(hook: AccountDeletionHook): void {
    this.hooks.push(hook);
  }

  /** Called by identity only, inside the account deletion's transaction, one hook after another. */
  async run(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    for (const hook of this.hooks) await hook(tx, userId);
  }
}

/**
 * Provides the one registry: imported by `IdentityModule` and by each module that registers a
 * hook (a Nest module is a singleton, so every importer shares the same instance).
 */
@Module({ providers: [AccountDeletionHooks], exports: [AccountDeletionHooks] })
export class AccountDeletionHooksModule {}
