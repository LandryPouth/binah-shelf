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

/** What the studio shows of the request a draft answers (story 11-09 review): the seller sees which one, and whether the copy fits it. */
export type RequestForDraft = {
  id: string;
  /** As the reader typed it, or the catalogue book's title when the request names one. */
  title: string;
  acceptedCondition: 'NEW_ONLY' | 'USED' | 'ANY';
  /** The request and every « moi aussi ». */
  readers: number;
  /** Why the draft as it is would be published alone, without answering: another book than the one the request names, a condition its reader refuses; null: it answers. */
  mismatch: 'BOOK' | 'CONDITION' | null;
};

/** What the draft holds now, to say whether its copy would answer the request. */
export type DraftForRequest = {
  title: string | null;
  author: string | null;
  condition: BookCondition | null;
  /** The rest of the book typed and the suggestion tapped: what decides which book the publish joins. */
  isbn: string | null;
  publisher: string | null;
  publishedYear: number | null;
  pages: number | null;
  language: string | null;
  fromEditionId: string | null;
};

/** Reads the request a draft answers, for its shop; null once that shop may no longer answer it. */
export type RequestDescriber = (tx: Prisma.TransactionClient, requestId: string, storeId: string, draft: DraftForRequest) => Promise<RequestForDraft | null>;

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
  private describer: RequestDescriber | null = null;

  register(hook: CopyPublishedHook): void {
    this.hooks.push(hook);
  }

  /** The module that owns requests says what the studio shows of one (one describer). */
  describeWith(describer: RequestDescriber): void {
    this.describer = describer;
  }

  /** The request a draft answers, as its shop sees it; null without a describer or once it may not be answered. */
  describe(tx: Prisma.TransactionClient, requestId: string, storeId: string, draft: DraftForRequest): Promise<RequestForDraft | null> {
    return this.describer ? this.describer(tx, requestId, storeId, draft) : Promise.resolve(null);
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
