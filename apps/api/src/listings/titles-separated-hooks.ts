import { Injectable, Module } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';

/** What a module does when two titles stop being one book, inside the removal's transaction (a hook that throws rolls it back). */
export type TitlesSeparatedHook = (tx: Prisma.TransactionClient, bookIds: string[]) => Promise<void>;

/**
 * Story 15-12: « Retirer ce titre » separates two titles that were one book, and `requests` had read
 * the copies of both. `listings` never imports `requests` (as `CopyPublishedHooks`), so `requests`
 * registers here what the separation changes of its own.
 */
@Injectable()
export class TitlesSeparatedHooks {
  private readonly hooks: TitlesSeparatedHook[] = [];

  register(hook: TitlesSeparatedHook): void {
    this.hooks.push(hook);
  }

  /** `bookIds`: the printings of the two titles. */
  async run(tx: Prisma.TransactionClient, bookIds: string[]): Promise<void> {
    for (const hook of this.hooks) await hook(tx, bookIds);
  }
}

/** The one registry, shared by `ListingsModule` (the admin's removal) and `RequestsModule`. */
@Module({ providers: [TitlesSeparatedHooks], exports: [TitlesSeparatedHooks] })
export class TitlesSeparatedHooksModule {}
