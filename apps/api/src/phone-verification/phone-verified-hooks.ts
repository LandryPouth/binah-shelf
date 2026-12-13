import { Injectable, Module } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';

/** What a module does of its own when an account verifies a number, inside the verification's transaction. */
export type PhoneVerifiedHook = (tx: Prisma.TransactionClient, userId: string, phoneE164: string) => Promise<void>;

/**
 * A number verified by its code is a durable fact for other modules (story 11-03, review round 1):
 * a reader's yes for another number, or another account's yes for this one, stops standing. The
 * verification rows themselves are purged after 30 days (`PhoneVerificationCleanup`), so a module
 * must not rely on reading them later: it acts here, once, at the moment of the verification.
 * The verification runs every hook inside its own transaction, so a hook that fails rolls the
 * verification back. This module never imports those modules; each hook writes its own tables only.
 */
@Injectable()
export class PhoneVerifiedHooks {
  private readonly hooks: PhoneVerifiedHook[] = [];

  register(hook: PhoneVerifiedHook): void {
    this.hooks.push(hook);
  }

  /** Called by `PhoneVerificationService.check` only, one hook after another. */
  async run(tx: Prisma.TransactionClient, userId: string, phoneE164: string): Promise<void> {
    for (const hook of this.hooks) await hook(tx, userId, phoneE164);
  }
}

/** The one registry, shared by every importer (a Nest module is a singleton). */
@Module({ providers: [PhoneVerifiedHooks], exports: [PhoneVerifiedHooks] })
export class PhoneVerifiedHooksModule {}
