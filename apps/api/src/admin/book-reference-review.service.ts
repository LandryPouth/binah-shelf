import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/public/index.js';
import {
  approveEdition,
  approvedEditionTarget,
  correctEdition,
  deskReference,
  type DuplicateOf,
  lockPendingEdition,
  lockWorks,
  type MergeTarget,
  moveEditionToWork,
  pendingReferenceCount,
  pendingReferences,
  readSearchQuery,
  type ReferenceCorrection,
  referenceNotFound,
  referenceNotPending,
  refuseEdition,
  removeMergedEdition,
  type ReviewedEdition,
  SellerEditionsService,
  type SellerEditionDto,
} from '../catalog/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { deliverLater } from '../common/mail/deliver-later.js';
import { MailSender } from '../common/mail/mail-sender.js';
import { composeMail } from '../common/mail/templates.js';
import { Prisma } from '../generated/prisma/client.js';
import type { SessionUser } from '../identity/public/index.js';
import { copiesOfEdition, copiesOfEditions, type DecidedCopy, DESK_THUMBNAILS_MAX, draftCopies, moveCopies } from '../listings/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type ShopContact, shopContacts } from '../shops/public/index.js';
import {
  type DecidedReferenceDto,
  type DuplicateReferenceDto,
  MergeLevel,
  type ReferenceQueueDto,
  ReferenceDecision,
  type ReferenceDetailDto,
} from './book-references.dto.js';
import { type ReferenceMail, referenceDecisionMail } from './reference-decision-mail.js';

type Tx = Prisma.TransactionClient;

/** The journal's codes (story 04-05, plan's Decisions), subject `BookEdition`. */
const ACTIONS: Record<string, ReferenceDecision> = {
  REFERENCE_APPROVED: ReferenceDecision.APPROVED,
  REFERENCE_CORRECTED: ReferenceDecision.CORRECTED,
  REFERENCE_MERGED: ReferenceDecision.MERGED,
  REFERENCE_REFUSED: ReferenceDecision.REFUSED,
};
const SUBJECT = 'BookEdition';

/** As 03-04 for shops: an admin never decides on a reference their own shop proposed. */
const ownReference = () => new ApiError(HttpStatus.FORBIDDEN, 'OWN_REFERENCE', 'Votre boutique a proposé cette fiche : un autre admin doit la traiter.');

/** What a decision answers, and the emails it sends after its commit. */
type Decided = { answer: DecidedReferenceDto; mails: { to: string; content: ReferenceMail }[] };

/**
 * Two decisions crossing on the same works: PostgreSQL broke a deadlock (40P01) or a
 * serialization failure (40001); Prisma names them P2034, a raw statement carries the SQLSTATE.
 * The other decision went through: 409, never a 500 (review 04-05, P2-2).
 */
function crossedAnotherDecision(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError || error instanceof Prisma.PrismaClientUnknownRequestError)) return false;
  if ('code' in error && error.code === 'P2034') return true;
  return /40P01|40001|deadlock detected|could not serialize/i.test(`${error.message} ${JSON.stringify((error as { meta?: unknown }).meta ?? {})}`);
}

const decisionCrossed = () =>
  new ApiError(HttpStatus.CONFLICT, 'DECISION_CROSSED', 'Une autre décision vient de toucher ce livre : rechargez la file, puis recommencez.');

const isUniqueViolation = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

const toDuplicate = (dup: DuplicateOf | null): DuplicateReferenceDto | null => dup && { ...dup };

/**
 * The guichet's « Fiches livres » (story 04-05): the queue, the detail, and the four decisions.
 * Called only from `@Roles('ADMIN')` routes. Each decision runs in one transaction it holds: the
 * reference decided through `catalog/public`, its copies moved or drafted through
 * `listings/public`, and one journal line (actor, reason, before/after); the proposing shop's
 * owner is emailed after the commit (a refusal or a merge), and a failed email never undoes it.
 */
@Injectable()
export class BookReferenceReviewService {
  private readonly logger = new Logger(BookReferenceReviewService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mail: MailSender,
    private readonly editions: SellerEditionsService,
  ) {}

  /** The pending references, oldest first (at most REFERENCE_QUEUE_MAX), with their shop, copies and thumbnails, and how many wait in all. */
  async queue(admin: SessionUser): Promise<ReferenceQueueDto> {
    const [rows, total] = await Promise.all([pendingReferences(this.prisma), pendingReferenceCount(this.prisma)]);
    const shops = await shopContacts(this.prisma, rows.map((row) => row.proposedByStoreId));
    const copies = await copiesOfEditions(this.prisma, rows.map((row) => row.id));
    const items = rows.map(({ proposedByStoreId, duplicate, submittedAt, ...row }) => {
      const shop = shops.get(proposedByStoreId);
      const attached = copies.get(row.id) ?? [];
      return {
        ...row,
        submittedAt: submittedAt.toISOString(),
        shop: { id: proposedByStoreId, name: shop?.name ?? '' },
        duplicate: toDuplicate(duplicate),
        copies: attached.length,
        thumbnails: attached.flatMap((copy) => (copy.photoUrl ? [copy.photoUrl] : [])).slice(0, DESK_THUMBNAILS_MAX),
        ownedByYou: shop?.ownerId === admin.id,
      };
    });
    return { items, total: Math.max(total, items.length) };
  }

  /** A proposed reference in full, whatever became of it (a refused one shows the ISBN it gave back). 404 otherwise. */
  async detail(id: string, admin: SessionUser): Promise<ReferenceDetailDto> {
    const ref = await deskReference(this.prisma, id);
    if (!ref) throw referenceNotFound();
    const shop = (await shopContacts(this.prisma, [ref.proposedByStoreId])).get(ref.proposedByStoreId);
    const copies = (await copiesOfEditions(this.prisma, [id])).get(id) ?? [];
    const lines = await this.audit.history(SUBJECT, [id], Object.keys(ACTIONS));
    const names = await this.names(lines.map((line) => line.actorId));
    return {
      id: ref.id,
      workId: ref.workId,
      submittedAt: ref.submittedAt.toISOString(),
      newWork: ref.newWork,
      work: { title: ref.title, author: ref.author, language: ref.language, rayon: ref.rayon, summary: ref.summary, status: ref.workStatus },
      edition: {
        isbn: ref.isbn,
        refusedIsbn: ref.refusedIsbn,
        publisher: ref.publisher,
        publishedYear: ref.publishedYear,
        format: ref.format,
        pages: ref.pages,
        status: ref.status,
        reviewedAt: ref.reviewedAt?.toISOString() ?? null,
        reviewNote: ref.reviewNote,
      },
      shop: { id: ref.proposedByStoreId, name: shop?.name ?? '' },
      copies: copies.map(({ editionId: _edition, storeId: _store, ...copy }) => copy),
      duplicate: toDuplicate(ref.duplicate),
      history: lines.map((line) => ({
        decision: ACTIONS[line.action]!,
        at: line.createdAt.toISOString(),
        by: names.get(line.actorId) ?? '',
        reason: line.reason,
      })),
      ownedByYou: shop?.ownerId === admin.id,
    };
  }

  /** The merge picker: approved editions of approved works only (merging into anything else is refused anyway). */
  mergeTargets(q: unknown): Promise<SellerEditionDto[]> {
    const query = readSearchQuery(q);
    if (!query) throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_QUERY', 'Tapez un titre, un auteur ou un ISBN.');
    return this.editions.findApproved(query);
  }

  /** « Valider » (or « Garder séparée »): the reference approved, its waiting copies public. No email. */
  approve(id: string, admin: SessionUser): Promise<DecidedReferenceDto> {
    return this.decide(id, admin, async (tx, edition) => {
      const change = await approveEdition(tx, edition, admin.id);
      await this.journal(tx, admin, edition.id, 'REFERENCE_APPROVED', null, change.before, change.after);
      return { answer: this.answer(edition.id, ReferenceDecision.APPROVED, { editionId: edition.id, bookId: edition.bookId }), mails: [] };
    });
  }

  /** « Corriger puis valider »: the corrections, then the approval; one journal line with the fields before and after. */
  correct(id: string, admin: SessionUser, patch: ReferenceCorrection): Promise<DecidedReferenceDto> {
    return this.decide(id, admin, async (tx, edition) => {
      const fields = await correctEdition(tx, edition, patch);
      const status = await approveEdition(tx, edition, admin.id);
      await this.journal(tx, admin, edition.id, 'REFERENCE_CORRECTED', null, { ...fields.before, ...status.before }, { ...fields.after, ...status.after });
      return { answer: this.answer(edition.id, ReferenceDecision.CORRECTED, { editionId: edition.id, bookId: edition.bookId }), mails: [] };
    });
  }

  /**
   * « Fusionner »: into the approved edition `targetId` (`EDITION`: the copies move, the pending
   * edition and its emptied pending work are deleted), or under the approved work `targetId`
   * (`WORK`: the edition moves and is approved, the pending work is deleted). The owner is emailed.
   */
  merge(id: string, admin: SessionUser, level: MergeLevel, targetId: string): Promise<DecidedReferenceDto> {
    const works = level === MergeLevel.WORK ? [targetId] : [];
    return this.decide(
      id,
      admin,
      async (tx, edition, shop) => {
        let target: MergeTarget;
        let moved: DecidedCopy[];
        if (level === MergeLevel.EDITION) {
          target = await approvedEditionTarget(tx, targetId);
          moved = await moveCopies(tx, edition.id, target);
          await removeMergedEdition(tx, edition, target);
        } else {
          moved = await copiesOfEdition(tx, edition.id);
          target = await moveEditionToWork(tx, edition, targetId, admin.id);
        }
        await this.journal(
          tx,
          admin,
          edition.id,
          'REFERENCE_MERGED',
          null,
          { status: 'PENDING_REVIEW', workId: edition.bookId, title: edition.book.title, author: edition.book.author, isbn: edition.isbn },
          { level, editionId: target.editionId, workId: target.bookId, listingIds: moved.map((copy) => copy.id) },
        );
        const title = edition.book.title;
        return {
          answer: this.answer(edition.id, ReferenceDecision.MERGED, target),
          mails: [
            ...(shop.ownerEmail ? [{ to: shop.ownerEmail, content: { decision: 'MERGED' as const, title, into: target.title } }] : []),
            ...(await this.otherShops(tx, moved, shop.id)).map((to) => ({ to, content: { decision: 'COPY_MOVED' as const, title, into: target.title } })),
          ],
        };
      },
      works,
    );
  }

  /** « Refuser » with its reason: the reference REFUSED (its ISBN given back), its published copies back to draft, the owners emailed. */
  refuse(id: string, admin: SessionUser, reason: string): Promise<DecidedReferenceDto> {
    return this.decide(id, admin, async (tx, edition, shop) => {
      const change = await refuseEdition(tx, edition, admin.id, reason);
      const drafted = await draftCopies(tx, edition.id);
      await this.journal(tx, admin, edition.id, 'REFERENCE_REFUSED', reason, change.before, { ...change.after, draftedListingIds: drafted.map((copy) => copy.id) });
      const title = edition.book.title;
      return {
        answer: this.answer(edition.id, ReferenceDecision.REFUSED, { editionId: edition.id, bookId: edition.bookId }),
        mails: [
          ...(shop.ownerEmail ? [{ to: shop.ownerEmail, content: { decision: 'REFUSED' as const, title, reason } }] : []),
          ...(await this.otherShops(tx, drafted, shop.id)).map((to) => ({ to, content: { decision: 'COPY_DRAFTED' as const, title, reason } })),
        ],
      };
    });
  }

  /** The owners' addresses of the shops other than the proposer's whose copies `copies` the decision moved or drafted (one each; none for a deleted account). */
  private async otherShops(tx: Tx, copies: DecidedCopy[], proposerId: string): Promise<string[]> {
    const ids = [...new Set(copies.map((copy) => copy.storeId))].filter((storeId) => storeId !== proposerId);
    const contacts = await shopContacts(tx, ids);
    return ids.flatMap((storeId) => contacts.get(storeId)?.ownerEmail ?? []);
  }

  /**
   * One decision in one transaction: the edition locked and checked pending (404, 409
   * `NOT_PENDING`; a reference merged away meanwhile is gone, and answers 409 too), its work and
   * the `works` the decision joins locked next (`lockWorks`, P2-2), the admin's own shop refused
   * (403 `OWN_REFERENCE`), then `run`. Run once more when it lost a race on a unique index (an
   * ISBN or a slug proposed at the same instant, P3-9): the second run sees what the other wrote.
   * Crossing another decision is 409 `DECISION_CROSSED`. The emails after the commit.
   */
  private async decide(
    id: string,
    admin: SessionUser,
    run: (tx: Tx, edition: ReviewedEdition, shop: ShopContact) => Promise<Decided>,
    works: string[] = [],
  ): Promise<DecidedReferenceDto> {
    const once = () =>
      this.prisma.$transaction(async (tx) => {
        const edition = await lockPendingEdition(tx, id);
        await lockWorks(tx, [edition.bookId, ...works]);
        const shop = (await shopContacts(tx, [edition.proposedByStoreId])).get(edition.proposedByStoreId)!;
        if (shop.ownerId === admin.id) throw ownReference();
        return run(tx, edition, shop);
      });
    let decided: Decided;
    try {
      decided = await once().catch((error: unknown) => {
        if (isUniqueViolation(error)) return once();
        throw error;
      });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'REFERENCE_NOT_FOUND' && (await this.wasMerged(id))) throw referenceNotPending();
      if (crossedAnotherDecision(error)) throw decisionCrossed();
      throw error;
    }
    for (const mail of decided.mails)
      deliverLater(this.mail, this.logger, () => composeMail(mail.to, referenceDecisionMail(mail.content)), 'Reference decision email not delivered', {
        decision: mail.content.decision,
        editionId: id,
      });
    return decided.answer;
  }

  /** A reference merged into another no longer exists: its journal line says it was decided. */
  private async wasMerged(id: string): Promise<boolean> {
    return (await this.audit.history(SUBJECT, [id], ['REFERENCE_MERGED'])).length > 0;
  }

  private answer(id: string, decision: ReferenceDecision, at: { editionId: string; bookId: string }): DecidedReferenceDto {
    return { id, decision, editionId: at.editionId, workId: at.bookId };
  }

  private journal(tx: Tx, admin: SessionUser, editionId: string, action: string, reason: string | null, before: Prisma.InputJsonValue, after: Prisma.InputJsonValue) {
    return this.audit.record(tx, { actorId: admin.id, action, subjectType: SUBJECT, subjectId: editionId, reason, before, after });
  }

  /** The names of the accounts `ids` (the journal holds ids only). */
  private async names(ids: string[]): Promise<Map<string, string>> {
    const unique = [...new Set(ids)];
    if (!unique.length) return new Map();
    const users = await this.prisma.user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } });
    return new Map(users.map((u) => [u.id, u.name]));
  }
}
