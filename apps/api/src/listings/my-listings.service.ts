import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { CoverCandidates } from './covers/cover-candidates.service.js';
import { copyPictures, coverCount } from './covers/edition-covers.service.js';
import { claimedTitles, editionOfWork, IsbnFactsService, lockLeftEdition, lockWorks, othersPriceRange, referenceDecided, releaseClaims, removeIfOrphan, resolveBook, setCopyOtherTitle, type PriceRange, vouchPublished } from '../catalog/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { onceMoreIfCrossed } from '../common/errors/crossed-transaction.js';
import { ImageHost } from '../common/images/image-host.js';
import { Prisma } from '../generated/prisma/client.js';
import type { BookCondition, ListingPhotoKind } from '../generated/prisma/enums.js';
import type { SessionUser } from '../identity/public/index.js';
import { descriptionLanguage } from './listing-rules.js';
import { stockState, withStockHistory } from '../inventory/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedShop, ownShop } from '../shops/public/index.js';
import { attachablePhotos, checkPictures, destroyDiscarded, mainChoice, mainPhotoUrl, pictureCount, TABLE_OF_CONTENTS } from './listing-photos.js';
import { AuditService } from '../audit/public/index.js';
import { deletable, listingRemoved, shownStatus } from './listing-status.js';
import { removalsOf, type Removal } from './listing-moderation.service.js';
import { lostARace } from './seller-listings.service.js';
import type { MyListingDto, UpdateListingDto } from './seller-listings.dto.js';

type Tx = Prisma.TransactionClient;

export const listingNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'LISTING_NOT_FOUND', 'Ce livre est introuvable dans votre boutique.');
const notDeletable = () =>
  new ApiError(HttpStatus.CONFLICT, 'LISTING_NOT_DELETABLE', 'Ce livre a déjà été en ligne : retirez-le de la vente plutôt que de le supprimer.');
const stockHistoryKept = () =>
  new ApiError(HttpStatus.CONFLICT, 'STOCK_HISTORY_KEPT', 'Le stock de ce livre a déjà été corrigé : son historique est gardé, ce livre ne peut plus être supprimé.');
const notWithdrawable = () => new ApiError(HttpStatus.CONFLICT, 'NOT_PUBLISHED', 'Ce livre n’est pas en ligne.');
const alreadyPublished = () => new ApiError(HttpStatus.CONFLICT, 'ALREADY_PUBLISHED', 'Ce livre est déjà en ligne.');
const listingReserved = () =>
  new ApiError(HttpStatus.CONFLICT, 'LISTING_RESERVED', 'Ce livre est réservé : vous pourrez changer d’édition après la réservation.');
const editionNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'EDITION_NOT_FOUND', 'Ce livre est introuvable dans le catalogue.');

/** What a row of « Mes livres » reads. */
const MY_LISTING = {
  id: true,
  status: true,
  condition: true,
  priceXaf: true,
  quantity: true,
  reservedQuantity: true,
  lowStockThreshold: true,
  description: true,
  sellerRef: true,
  publishedAt: true,
  createdAt: true,
  storeId: true,
  editionId: true,
  book: { select: { slug: true, title: true, author: true, language: true, rayon: true } },
  edition: { select: { id: true, publisher: true, format: true, publishedYear: true, isbn: true, pages: true } },
  photos: { orderBy: { position: 'asc' }, select: { uploadId: true, url: true, isMain: true, kind: true } },
  useEditionCover: true,
} satisfies Prisma.ListingSelect;

type MyListingRow = Prisma.ListingGetPayload<{ select: typeof MY_LISTING }>;

/** A copy as a write reads it once locked. */
type LockedCopy = {
  id: string;
  status: Prisma.ListingGetPayload<{ select: { status: true } }>['status'];
  condition: BookCondition;
  description: string | null;
  publishedAt: Date | null;
  editionId: string;
  bookId: string;
  useEditionCover: boolean;
  reservedQuantity: number;
  photos: Array<{ uploadId: string; url: string; isMain: boolean; kind: ListingPhotoKind }>;
};

/** `stockHistory`: the copy's stock moved after it opened (story 05-01), so it is kept, never deleted. */
function toMyListing(row: MyListingRow, stockHistory: boolean, otherTitle: { title: string; language: string } | null, removal: Removal | null): MyListingDto {
  return {
    id: row.id,
    status: row.status,
    state: shownStatus(row),
    condition: row.condition,
    priceXaf: row.priceXaf,
    quantity: row.quantity,
    reservedQuantity: row.reservedQuantity,
    lowStockThreshold: row.lowStockThreshold,
    stockState: stockState(row),
    description: row.description,
    sellerRef: row.sellerRef,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    deletable: deletable(row) && !stockHistory,
    book: { slug: row.book.slug, title: row.book.title, author: row.book.author, language: row.book.language, rayon: row.book.rayon },
    edition: {
      id: row.edition.id,
      publisher: row.edition.publisher,
      format: row.edition.format,
      publishedYear: row.edition.publishedYear,
      isbn: row.edition.isbn,
      pages: row.edition.pages,
    },
    photos: row.photos.map((photo) => ({ id: photo.uploadId, url: photo.url, isMain: photo.isMain, tableOfContents: photo.kind === TABLE_OF_CONTENTS })),
    otherTitle,
    useEditionCover: row.useEditionCover,
    // Why the owner removed it (story 10-04), shown to its seller only; null unless REMOVED.
    removal: row.status === 'REMOVED' && removal ? { reason: removal.reason, removedAt: removal.removedAt.toISOString() } : null,
  };
}

/**
 * « Mes livres » (story 04-06): the caller's own copies, listed, changed, withdrawn, published
 * again, a draft deleted. Every write works on the shop the session's account owns, once
 * approved (`ownApprovedShop`, read `FOR SHARE` in the same transaction); the reads on the shop
 * it owns whatever its status (`ownShop`: one whose approval was taken away still sees its
 * copies, review P3-2). Another shop's copy answers 404 as an unknown one. Each write locks the copy's row first (`FOR UPDATE`), so two
 * actions on one copy are served one after the other and the second sees what the first did.
 * Quantity is never written here (epic 05's `inventory` owns it). A copy the owner removed (story
 * 10-04) refuses every write with 409 `LISTING_REMOVED`; its row reads why.
 */
@Injectable()
export class MyListingsService {
  private readonly logger = new Logger(MyListingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly images: ImageHost,
    private readonly audit: AuditService,
    private readonly facts: IsbnFactsService,
    private readonly covers: CoverCandidates,
  ) {}

  /** Every copy of the caller's shop, newest first, unpaged. */
  list(user: SessionUser): Promise<MyListingDto[]> {
    return this.prisma.$transaction(async (tx) => {
      const shop = await ownShop(tx, user.id);
      const rows = await tx.listing.findMany({ where: { storeId: shop.id }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: MY_LISTING });
      const ids = rows.map((row) => row.id);
      const kept = await withStockHistory(tx, ids);
      const titles = await claimedTitles(tx, ids);
      const removals = await removalsOf(this.audit, tx, rows.filter((row) => row.status === 'REMOVED').map((row) => row.id));
      return rows.map((row) => toMyListing(row, kept.has(row.id), titles.get(row.id) ?? null, removals.get(row.id) ?? null));
    });
  }

  /** One copy of the caller's shop, for its edit view. */
  one(user: SessionUser, id: string): Promise<MyListingDto> {
    return this.prisma.$transaction(async (tx) => {
      const shop = await ownShop(tx, user.id);
      return this.read(tx, shop.id, id);
    });
  }

  /**
   * Changes the copy `id` (only the fields sent), with the rules of its creation: a published copy
   * keeps at least one photo, whatever its condition (a withdrawn one may lose them all, `publish`
   * then asks). A published copy's change is public at once. Photos left out are removed: their
   * uploads marked DISCARDED, then destroyed (best effort, the daily cleanup catches a failure).
   * `book` (story 04-07, any status, A3): the book found or created with the rules of a creation
   * (`resolveBook`); the copy may move to another work or edition and keeps its id, so a reader's
   * shelf keeps it. The work and edition it left are deleted in the same transaction when a shop
   * made them and no copy is left on them (`removeIfOrphan`).
   */
  async update(user: SessionUser, id: string, dto: UpdateListingDto, acceptLanguage?: string): Promise<MyListingDto> {
    // An ISBN never looked up is looked up first, outside the transaction (story 15-07), and only for the
    // shop's own copy (review P1: an unknown id asks no source; `write` then answers 403 or 404).
    if (dto.book) {
      const shop = await this.prisma.$transaction((tx) => ownApprovedShop(tx, user.id));
      const own = await this.prisma.listing.findFirst({ where: { id, storeId: shop.id }, select: { id: true } });
      if (own) await this.facts.prepare(dto.book.isbn, { accountId: user.id, storeId: shop.id });
    }
    const { listing, discarded } = await this.write(
      user,
      id,
      (tx, storeId, current) => this.applyChange(tx, user, storeId, current, dto, acceptLanguage),
      dto.book === undefined ? undefined : (tx, _storeId, editionId) => lockLeftEdition(tx, editionId),
    );
    await this.destroy(discarded);
    // Story 15-08: a published copy keeping the box promotes its held cover, after the commit.
    this.covers.afterPublishOf(id);
    return listing;
  }

  /**
   * « Publier » a studio draft that changes the copy `id` (story 15-06), inside `tx` (the caller's
   * transaction, which deletes the draft): the change with `update`'s rules, the locks in its order
   * (the edition, then the copy), then a draft or withdrawn copy published with `publish`'s rules; a
   * published one stays published; a copy the owner removed (story 10-04) is 409 `LISTING_REMOVED`. `held`: the uploads the draft holds, taken whatever their age.
   * Answers the public ids of the photos it discarded, to destroy once committed.
   */
  async applyDraft(tx: Tx, user: SessionUser, storeId: string, id: string, dto: UpdateListingDto, acceptLanguage: string | undefined, held: readonly string[]): Promise<string[]> {
    let editionId: string | null = null;
    if (dto.book !== undefined) {
      const seen = await tx.listing.findFirst({ where: { id, storeId }, select: { editionId: true, status: true } });
      if (!seen) throw listingNotFound();
      // A copy the owner removed (story 10-04): refused before its edition is locked (review round 2, P3-5).
      if (seen.status === 'REMOVED') throw listingRemoved();
      await lockLeftEdition(tx, seen.editionId);
      editionId = seen.editionId;
    }
    const current = await this.lock(tx, storeId, id);
    // A copy the owner removed (story 10-04): a studio draft never changes nor republishes it; only the owner restores it (review round 2, P1).
    if (current.status === 'REMOVED') throw listingRemoved();
    if (editionId !== null && current.editionId !== editionId) throw referenceDecided();
    const discarded = await this.applyChange(tx, user, storeId, current, dto, acceptLanguage, held);
    if (current.status !== 'PUBLISHED') {
      const changed = await this.lock(tx, storeId, id);
      const cover = await coverCount(tx, changed.editionId, changed.useEditionCover);
      const toc = changed.photos.filter((photo) => photo.kind === TABLE_OF_CONTENTS).length;
      checkPictures(true, changed.photos.length - toc, cover, pictureCount(changed.photos.length, cover), toc);
      await tx.listing.update({ where: { id }, data: { status: 'PUBLISHED', publishedAt: changed.publishedAt ?? new Date() } });
      await vouchPublished(tx, id, changed.bookId);
    }
    return discarded;
  }

  /** `update`'s change of the copy `current`, locked; answers the public ids of the photos it discarded. */
  private async applyChange(
    tx: Tx,
    user: SessionUser,
    storeId: string,
    current: LockedCopy,
    dto: UpdateListingDto,
    acceptLanguage: string | undefined,
    held: readonly string[] = [],
  ): Promise<string[]> {
    const id = current.id;
    const data: Prisma.ListingUncheckedUpdateInput = {};
    let left: { editionId: string; bookId: string } | null = null;
    if (dto.book !== undefined) {
      const edition = await resolveBook(tx, storeId, dto.book, dto.fromEditionId, { listingId: id, editionId: current.editionId, bookId: current.bookId });
      if (edition.editionId !== current.editionId) {
        // Story 15-06: a copy held in a checkout keeps its edition until the hold ends (its order keeps its snapshot either way).
        if (current.reservedQuantity > 0) throw listingReserved();
        data.editionId = edition.editionId;
        data.bookId = edition.bookId;
        left = { editionId: current.editionId, bookId: current.bookId };
      }
    }
    if (dto.condition !== undefined) data.condition = dto.condition;
    if (dto.priceXaf !== undefined) data.priceXaf = dto.priceXaf;
    if (dto.description !== undefined) {
      // The language this description is written in (story 12-04): a new text, a new language;
      // none once cleared. The same text sent again (a form saves every field) keeps its language.
      if (dto.description !== current.description) {
        data.description = dto.description;
        data.descriptionLang = dto.description ? descriptionLanguage(user, acceptLanguage) : null;
      }
    }
    if (dto.sellerRef !== undefined) data.sellerRef = dto.sellerRef;

    let discarded: string[] = [];
    // Story 11-05: the table of contents counts among the pictures, never as the photo a public copy needs.
    const tocOf = (uploadIds: string[]) => uploadIds.filter((uploadId) => current.photos.some((photo) => photo.uploadId === uploadId && photo.kind === TABLE_OF_CONTENTS)).length;
    let photoCount = current.photos.length;
    let tocCount = tocOf(current.photos.map((photo) => photo.uploadId));
    // The main photo (story 15-02), checked before any photo is written: a wrong one changes nothing.
    const kept = current.photos.find((photo) => photo.isMain)?.uploadId ?? null;
    if (dto.photoUploadIds !== undefined) {
      const main = mainChoice(dto.photoUploadIds, dto.mainUploadId, kept);
      const result = await this.replacePhotos(tx, storeId, current, dto.photoUploadIds, main, held);
      discarded = result.discarded;
      photoCount = dto.photoUploadIds.length;
      tocCount = tocOf(dto.photoUploadIds);
      data.photoUrl = result.mainUrl;
    } else if (dto.mainUploadId !== undefined) {
      const main = mainChoice(current.photos.map((photo) => photo.uploadId), dto.mainUploadId);
      if (main !== kept) {
        // Cleared first: the partial unique index allows one main photo per copy at any moment.
        await tx.listingPhoto.updateMany({ where: { listingId: id, isMain: true }, data: { isMain: false } });
        if (main !== null) await tx.listingPhoto.update({ where: { uploadId: main }, data: { isMain: true } });
      }
      data.photoUrl = mainPhotoUrl(current.photos, main, current.photos.find((photo) => photo.kind === TABLE_OF_CONTENTS)?.uploadId ?? null);
    }
    if (dto.useEditionCover !== undefined) data.useEditionCover = dto.useEditionCover;
    // Story 15-01: between 1 and 6 pictures, the edition's cover counting as one when kept (15-08: FOUND for the 1, FOUND or PENDING for the 6). A public
    // copy keeps at least one; a draft or a withdrawn one may lose them all (publishing again asks).
    const useEditionCover = dto.useEditionCover ?? current.useEditionCover;
    const editionId = (data.editionId as string | undefined) ?? current.editionId;
    const before = await copyPictures(tx, current);
    checkPictures(current.status === 'PUBLISHED', photoCount - tocCount, await coverCount(tx, editionId, useEditionCover), before, tocCount);
    if (Object.keys(data).length) await tx.listing.update({ where: { id }, data });
    // Its other-language title (story 15-03): a copy moved to another book leaves its claim behind
    // (another edition of the same book keeps it: review round 2); `otherTitle` sent replaces it (null drops it).
    if (left && left.bookId !== data.bookId) await releaseClaims(tx, id);
    if (dto.otherTitle !== undefined)
      await setCopyOtherTitle(tx, (data.bookId as string | undefined) ?? current.bookId, { listingId: id, storeId }, dto.otherTitle);
    if (left) await removeIfOrphan(tx, left.editionId, left.bookId);
    return discarded;
  }

  /** « Retirer »: a published copy leaves every reader answer (WITHDRAWN); readers who kept it see it « Plus disponible ». */
  async withdraw(user: SessionUser, id: string): Promise<MyListingDto> {
    const { listing } = await this.write(user, id, async (tx, _storeId, current) => {
      if (current.status !== 'PUBLISHED') throw notWithdrawable();
      // Its work's key before anything is written (story 15-12): releasing its title may end a pair, and
      // a sold-out copy leaving changes no summary that would have taken it.
      await lockWorks(tx, [current.bookId]);
      await tx.listing.update({ where: { id }, data: { status: 'WITHDRAWN' } });
      // A withdrawn copy no longer vouches for its other-language title (story 15-03).
      await releaseClaims(tx, id);
      return [];
    });
    return listing;
  }

  /**
   * « Publier » a draft or « Remettre en ligne » a withdrawn copy, under the rules of a
   * publication: a photo, or its edition's FOUND cover kept (story 15-01), whatever the condition (400 `PHOTO_REQUIRED`, story 04-07; a copy
   * published before without one stays online until withdrawn). Public at once: no book sheet is
   * reviewed (story 04-08). `publishedAt` keeps its first publication.
   */
  async publish(user: SessionUser, id: string): Promise<MyListingDto> {
    const { listing } = await this.write(user, id, async (tx, _storeId, current) => {
      if (current.status === 'PUBLISHED') throw alreadyPublished();
      // Publishing adds no picture: the cap is checked where pictures are added, never here (review P3).
      const cover = await coverCount(tx, current.editionId, current.useEditionCover);
      const toc = current.photos.filter((photo) => photo.kind === TABLE_OF_CONTENTS).length;
      checkPictures(true, current.photos.length - toc, cover, pictureCount(current.photos.length, cover), toc);
      await tx.listing.update({ where: { id }, data: { status: 'PUBLISHED', publishedAt: current.publishedAt ?? new Date() } });
      // Story 15-12: the title typed on the draft now has its shop's vote.
      await vouchPublished(tx, id, current.bookId);
      return [];
    });
    this.covers.afterPublishOf(id);
    return listing;
  }

  /**
   * « Supprimer » a draft never published: gone, its photos destroyed; anything else 409 `LISTING_NOT_DELETABLE`. A copy
   * whose stock was corrected keeps its history (story 05-01): 409 `STOCK_HISTORY_KEPT`; its opening
   * balance alone goes with it. The work and
   * edition a shop made, left with no copy, are deleted with it (story 04-07, `removeIfOrphan`).
   */
  async remove(user: SessionUser, id: string): Promise<void> {
    // Story 15-11: one that crosses another write of its work is run again, then 409, never a 500.
    const discarded = await onceMoreIfCrossed(() => this.prisma.$transaction(async (tx) => {
      const shop = await ownApprovedShop(tx, user.id);
      // Its edition first, then the copy (the order every write takes), so the cleanup below already holds it.
      const seen = await tx.listing.findFirst({ where: { id, storeId: shop.id }, select: { editionId: true } });
      if (!seen) throw listingNotFound();
      await lockLeftEdition(tx, seen.editionId);
      const current = await this.lock(tx, shop.id, id);
      if (current.editionId !== seen.editionId) throw referenceDecided();
      if (current.status === 'REMOVED') throw listingRemoved();
      if (!deletable(current)) throw notDeletable();
      // Its stock history is kept forever (story 05-01): only a copy with no movement but its opening balance goes.
      if ((await withStockHistory(tx, [id])).size > 0) throw stockHistoryKept();
      const uploads = current.photos.map((photo) => photo.uploadId);
      // Story 15-11: its work's lock before the book may be written (`removeIfOrphan`).
      await lockWorks(tx, [current.bookId]);
      // Its other-language title goes with it when no other copy vouches for it (story 15-03).
      await releaseClaims(tx, id);
      await tx.listing.delete({ where: { id } });
      // The work and edition a shop made, left with no copy, go with it (story 04-07).
      await removeIfOrphan(tx, current.editionId, current.bookId);
      return this.discard(tx, uploads);
    }), referenceDecided);
    await this.destroy(discarded);
  }

  /** « Autres « bon état » »: the other shops' price range for an edition; null below three shops. */
  async priceRange(user: SessionUser, editionId: string, condition: BookCondition): Promise<PriceRange | null> {
    return this.prisma.$transaction(async (tx) => {
      const shop = await ownApprovedShop(tx, user.id);
      if (!(await editionOfWork(tx, editionId))) throw editionNotFound();
      return othersPriceRange(tx, editionId, condition, shop.id);
    });
  }

  /**
   * Runs `change` on the copy `id` of the caller's approved shop, locked, in one transaction;
   * answers the copy as it then is, and the public ids of the photos `change` discarded.
   * `references`: run on the copy's edition, read unlocked, before the copy is locked, to lock
   * its edition first (an edit of its book, story 04-07: the edition, then its copies, the one
   * order every write takes); the copy moved meanwhile (another edit of it) is 409
   * `REFERENCE_DECIDED`. A deadlock or serialization failure runs the write once more (it sees
   * what the other wrote); crossing again, 409 `REFERENCE_DECIDED`, never a 500.
   */
  private async write(
    user: SessionUser,
    id: string,
    change: (tx: Tx, storeId: string, current: LockedCopy) => Promise<string[]>,
    references?: (tx: Tx, storeId: string, editionId: string) => Promise<void>,
  ): Promise<{ listing: MyListingDto; discarded: string[] }> {
    try {
      return await this.transaction(user, id, change, references);
    } catch (error) {
      // A new ISBN or slug taken, or a work deleted, by another shop at the same instant (story 04-07): once more, on what it wrote.
      if (!lostARace(error)) throw error;
      return this.transaction(user, id, change, references);
    }
  }

  private async transaction(
    user: SessionUser,
    id: string,
    change: (tx: Tx, storeId: string, current: LockedCopy) => Promise<string[]>,
    references?: (tx: Tx, storeId: string, editionId: string) => Promise<void>,
  ): Promise<{ listing: MyListingDto; discarded: string[] }> {
    // A write that crossed another (an edit of the same copy, or, story 05-06, a stock write
    // locking the same books) runs once more and sees it; crossing again, REFERENCE_DECIDED.
    return onceMoreIfCrossed(() =>
      this.prisma.$transaction(async (tx) => {
        const shop = await ownApprovedShop(tx, user.id);
        let editionId: string | null = null;
        if (references) {
          const seen = await tx.listing.findFirst({ where: { id, storeId: shop.id }, select: { editionId: true, status: true } });
          if (!seen) throw listingNotFound();
          // A copy the owner removed (story 10-04): 409 `LISTING_REMOVED` before its edition is locked, never another code (review round 2, P3-5).
          if (seen.status === 'REMOVED') throw listingRemoved();
          await references(tx, shop.id, seen.editionId);
          editionId = seen.editionId;
        }
        const current = await this.lock(tx, shop.id, id);
        // A copy the owner removed (story 10-04): its seller changes nothing on it; only the owner restores it.
        if (current.status === 'REMOVED') throw listingRemoved();
        if (editionId !== null && current.editionId !== editionId) throw referenceDecided();
        const discarded = await change(tx, shop.id, current);
        return { listing: await this.read(tx, shop.id, id), discarded };
      }),
      referenceDecided,
    );
  }

  /** The copy `id` of the shop `storeId`, locked `FOR UPDATE`, with its photos; else 404. */
  private async lock(tx: Tx, storeId: string, id: string): Promise<LockedCopy> {
    const [row] = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
      SELECT "id" FROM "Listing" WHERE "id" = ${id}::uuid AND "storeId" = ${storeId}::uuid FOR UPDATE`);
    if (!row) throw listingNotFound();
    return tx.listing.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        status: true,
        condition: true,
        description: true,
        publishedAt: true,
        editionId: true,
        bookId: true,
        useEditionCover: true,
        reservedQuantity: true,
        photos: { orderBy: { position: 'asc' }, select: { uploadId: true, url: true, isMain: true, kind: true } },
      },
    });
  }

  /** The copy `id` of the shop `storeId` as « Mes livres » shows it; else 404. */
  private async read(tx: Tx, storeId: string, id: string): Promise<MyListingDto> {
    const row = await tx.listing.findFirst({ where: { id, storeId }, select: MY_LISTING });
    if (!row) throw listingNotFound();
    const removal = row.status === 'REMOVED' ? ((await removalsOf(this.audit, tx, [id])).get(id) ?? null) : null;
    return toMyListing(row, (await withStockHistory(tx, [id])).has(id), (await claimedTitles(tx, [id])).get(id) ?? null, removal);
  }

  /**
   * The copy's photos become `uploadIds` in this order: its own kept as they are, new ones
   * taken from the shop's ready uploads (`attachablePhotos`: 400 `PHOTO_NOT_AVAILABLE` otherwise),
   * the rest discarded; `main` (story 15-02, already checked to be one of them, or null) is marked
   * `isMain`. Answers the main photo's URL (`main`, else the first) and the public ids to destroy.
   */
  private async replacePhotos(
    tx: Tx,
    storeId: string,
    current: { id: string; photos: Array<{ uploadId: string; url: string; kind: ListingPhotoKind }> },
    given: string[],
    main: string | null,
    held: readonly string[] = [],
  ): Promise<{ mainUrl: string | null; discarded: string[] }> {
    // Story 11-05: the table of contents stays marked while it stays, and stays last.
    const toc = current.photos.find((photo) => photo.kind === TABLE_OF_CONTENTS && given.includes(photo.uploadId))?.uploadId ?? null;
    const uploadIds = toc ? [...given.filter((uploadId) => uploadId !== toc), toc] : given;
    const own = new Map(current.photos.map((photo) => [photo.uploadId, photo.url]));
    const added = await attachablePhotos(tx, this.images, storeId, uploadIds.filter((uploadId) => !own.has(uploadId)), new Date(), held);
    const urls = new Map([...own, ...added.map((photo) => [photo.uploadId, photo.url] as const)]);
    const removed = current.photos.map((photo) => photo.uploadId).filter((uploadId) => !uploadIds.includes(uploadId));
    await tx.listingPhoto.deleteMany({ where: { listingId: current.id } });
    if (uploadIds.length)
      await tx.listingPhoto.createMany({
        data: uploadIds.map((uploadId, position) => ({
          listingId: current.id,
          uploadId,
          position,
          url: urls.get(uploadId)!,
          isMain: uploadId === main,
          kind: uploadId === toc ? TABLE_OF_CONTENTS : 'PHOTO',
        })),
      });
    const photos = uploadIds.map((uploadId) => ({ uploadId, url: urls.get(uploadId)! }));
    return { mainUrl: mainPhotoUrl(photos, main, toc), discarded: await this.discard(tx, removed) };
  }

  /** Marks the uploads `uploadIds` DISCARDED (a listing can no longer take them); answers their public ids, to destroy once committed. */
  private async discard(tx: Tx, uploadIds: string[]): Promise<string[]> {
    if (uploadIds.length === 0) return [];
    await tx.photoUpload.updateMany({ where: { id: { in: uploadIds } }, data: { status: 'DISCARDED', discardedAt: new Date() } });
    const rows = await tx.photoUpload.findMany({ where: { id: { in: uploadIds } }, select: { publicId: true } });
    return rows.map((row) => row.publicId);
  }

  private async destroy(publicIds: string[]): Promise<void> {
    for (const publicId of publicIds) await destroyDiscarded(this.images, publicId, this.logger);
  }
}
