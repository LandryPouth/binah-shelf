import { Injectable, Module } from '@nestjs/common';
import type { BookCondition } from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';

/** A new copy the studio just published from a draft opened for a reader's request (story 11-09). */
export type PublishedForRequest = {
  /** The request the draft was opened for (`ListingDraft.requestId`): a hint, checked by the hook's owner. */
  requestId: string;
  listingId: string;
  bookId: string;
  storeId: string;
  /** The shop's owner who published it (the session). */
  userId: string;
  condition: BookCondition;
  priceXaf: number;
};

/** What runs once the publish committed (a message to send): never inside it, never failing it. */
export type AfterCommit = () => void;

/**
 * What a module does when a copy is published for a request, inside the publish's transaction: a
 * hook that throws rolls the publish back (its error is the publish's answer).
 */
export type CopyPublishedHook = (
  tx: Prisma.TransactionClient,
  copy: PublishedForRequest,
) => Promise<AfterCommit[]>;

/**
 * Story 11-09: « Je l'ai » opens the studio on a draft that remembers the request; publishing that
 * draft answers the request. `listings` never imports `requests` (epic 11's boundaries): `requests`
 * registers here what an answer by a copy writes, as modules do with `AccountDeletionHooks`.
 */
@Injectable()
export class CopyPublishedHooks {
  private readonly hooks: CopyPublishedHook[] = [];

  register(hook: CopyPublishedHook): void {
    this.hooks.push(hook);
  }

  /** Called by the studio's publish only, inside its transaction; the returned work runs after the commit. */
  async run(
    tx: Prisma.TransactionClient,
    copy: PublishedForRequest,
  ): Promise<AfterCommit[]> {
    const after: AfterCommit[] = [];
    for (const hook of this.hooks) after.push(...(await hook(tx, copy)));
    return after;
  }
}

/** The one registry, shared by `ListingsModule` (the studio's publish) and `RequestsModule`. */
@Module({ providers: [CopyPublishedHooks], exports: [CopyPublishedHooks] })
export class CopyPublishedHooksModule {}
