import { HttpStatus, Injectable } from '@nestjs/common';
import { CoverCandidates } from './covers/cover-candidates.service.js';
import { coverCount } from './covers/edition-covers.service.js';
import { type EditionOfWork, IsbnFactsService, readSearchQuery, referenceDecided, resolveBook, SellerEditionsService, setCopyOtherTitle, type SellerEditionDto } from '../catalog/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { crossedAnotherTransaction } from '../common/errors/crossed-transaction.js';
import { ImageHost } from '../common/images/image-host.js';
import { Prisma } from '../generated/prisma/client.js';
import type { SessionUser, UserLocale } from '../identity/public/index.js';
import { openingBalance } from '../inventory/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedShop, type OwnApprovedShop } from '../shops/public/index.js';
import { attachablePhotos, checkPictures, mainChoice, mainPhotoUrl, TABLE_OF_CONTENTS } from './listing-photos.js';
import { QUANTITY_MIN, descriptionLanguage } from './listing-rules.js';
import type { CreateListingDto, ListingCopyDto, SellerListingDto } from './seller-listings.dto.js';

/**
 * Whether `error` is a race lost to another shop's write at the same instant (story 04-07): a
 * new ISBN or a new work's slug taken meanwhile (P2002, unique index), or a work or edition an
 * edit's cleanup deleted meanwhile (P2003, the copy's foreign key), or a deadlock with it (two
 * shops adding to one work while an edit cleans it up, review 04-07 P2-1).
 */
export const lostARace = (error: unknown) =>
  (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === 'P2002' || error.code === 'P2003')) || crossedAnotherTransaction(error);

/** How many times a creation runs when it keeps losing races (review 04-07 round 2, P3-B). */
const RACE_ATTEMPTS = 3;

/**
 * `work` run in a transaction, again when it lost a race (`lostARace`), up to `RACE_ATTEMPTS`
 * runs. Each run reads what the others wrote: the ISBN then names its edition (rule 1), the
 * deleted work is gone. The last loss is the caller's to answer (409, never a 500).
 */
export async function retriedOnRace<T>(prisma: PrismaService, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(work);
    } catch (error) {
      if (!lostARace(error) || attempt === RACE_ATTEMPTS) throw error;
    }
  }
}

/**
 * A seller's own copies (story 04-02). Every action works on the shop the session's account owns
 * and only once it is approved (`shops/public`); never on a shop the request names. Listing writes
 * are not journaled (rule D1: a seller's own catalogue is not a sensitive operation); `createdAt`
 * and `publishedAt` say when.
 */
@Injectable()
export class SellerListingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly editions: SellerEditionsService,
    private readonly images: ImageHost,
    private readonly facts: IsbnFactsService,
    private readonly covers: CoverCandidates,
  ) {}

  /** The caller's approved shop, or 403 `SHOP_NOT_APPROVED`. */
  shop(user: SessionUser): Promise<OwnApprovedShop> {
    return this.prisma.$transaction((tx) => ownApprovedShop(tx, user.id));
  }

  /** « Le livre »: the books matching `q`, every shop's (story 04-08), as suggestions for a seller of an approved shop (story 04-07). */
  async findEditions(user: SessionUser, q: unknown): Promise<SellerEditionDto[]> {
    // Only a seller of an approved shop searches (403 otherwise); the answer is the same for every shop.
    await this.shop(user);
    const query = readSearchQuery(q);
    if (!query) throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_QUERY', 'Tapez un titre, un auteur ou un ISBN.');
    return this.editions.find(query);
  }

  /**
   * « Publier sur ma vitrine » or « Garder en brouillon » (story 04-07, one form): the book
   * `dto.book` found or created (`resolveBook` of catalog: ISBN, the suggestion left unchanged,
   * the printing of its title, author and language (story 15-13), or new; public at once), then one copy of it in the
   * caller's approved shop, in one transaction: nothing is written when any step refuses. The
   * shop's approval is read in the same transaction (`FOR SHARE`), so a shop losing it meanwhile
   * adds nothing. Not idempotent: a double tap is two copies (recorded risk). Its photos (story
   * 04-03) are the shop's ready uploads in the order given; published, it needs one, whatever the
   * condition (`PHOTO_REQUIRED`). Races lost on every run answer 409 `REFERENCE_DECIDED`.
   */
  async create(user: SessionUser, dto: CreateListingDto, acceptLanguage?: string): Promise<SellerListingDto> {
    // An ISBN never looked up is looked up first, outside the transaction: the lock reads its facts inside (story 15-07),
    // only for a seller of an approved shop, within the account's share (review P1).
    const shop = await this.shop(user);
    await this.facts.prepare(dto.book.isbn, { accountId: user.id, storeId: shop.id });
    try {
      const listing = await retriedOnRace(this.prisma, (tx) => this.createCopy(tx, user, dto, acceptLanguage));
      // Story 15-08: published with the box kept, the held cover enters the catalogue, after the commit.
      this.covers.afterPublishOf(listing.id);
      return listing;
    } catch (error) {
      // A work or edition deleted meanwhile (P2003), or races lost on every run: 409, the seller searches the book again.
      if (lostARace(error)) throw referenceDecided();
      throw error;
    }
  }

  /**
   * The creation itself, inside `tx` (the caller's transaction): `create`'s, and « Publier » of a
   * studio draft (story 15-06), which deletes the draft in the same transaction. `held`: the uploads
   * that draft holds, taken whatever their age.
   */
  async createCopy(tx: Prisma.TransactionClient, user: SessionUser, dto: CreateListingDto, acceptLanguage?: string, held: readonly string[] = []): Promise<SellerListingDto> {
    const shop = await ownApprovedShop(tx, user.id);
    const edition = await resolveBook(tx, shop.id, dto.book, dto.fromEditionId);
    const { listing, photos, quantity } = await this.writeCopy(tx, shop.id, edition, dto, user.id, descriptionLanguage(user, acceptLanguage), held);
    // « Ce livre existe aussi en … sous le titre… » (story 15-03): published at once, vouched for by this copy.
    if (dto.otherTitle) await setCopyOtherTitle(tx, edition.bookId, { listingId: listing.id, storeId: shop.id }, dto.otherTitle);
    return {
      id: listing.id,
      status: listing.status,
      condition: listing.condition,
      priceXaf: listing.priceXaf,
      quantity,
      description: listing.description,
      sellerRef: listing.sellerRef,
      publishedAt: listing.publishedAt?.toISOString() ?? null,
      createdAt: listing.createdAt.toISOString(),
      book: { slug: edition.bookSlug, title: edition.title },
      photos: photos.map((photo) => photo.url),
    };
  }

  /**
   * The copy `copy` of `edition` in the shop `storeId`, inside `tx`, with its photos (story 04-03):
   * the shop's ready uploads in the order given, the main one (`mainUploadId`, else the first, story 15-02)
   * `photoUrl`; a copy is published
   * only with one, whatever its condition (`PHOTO_REQUIRED`, story 04-07). Its stock (story 05-01): the
   * copy is written at 0, then `inventory/public` opens it at `copy.quantity` (1 when left out) with
   * its `OPENING_BALANCE` movement by `actorId`, in the same transaction; `listings` never writes
   * `Listing.quantity` itself.
   */
  private async writeCopy(tx: Prisma.TransactionClient, storeId: string, edition: EditionOfWork, copy: ListingCopyDto, actorId: string, writtenIn: UserLocale, held: readonly string[]) {
    // The main photo (story 15-02) is checked first: a wrong one changes nothing.
    // Story 11-05: the table of contents, when given, is the copy's last photo.
    const toc = copy.tableOfContentsUploadId ?? null;
    const uploadIds = [...(copy.photoUploadIds ?? []), ...(toc ? [toc] : [])];
    const main = mainChoice(uploadIds, copy.mainUploadId);
    const photos = await attachablePhotos(tx, this.images, storeId, uploadIds, new Date(), held);
    // Story 15-01: between 1 and 6 pictures to publish, the edition's FOUND cover counting as one when kept.
    const useEditionCover = copy.useEditionCover ?? false;
    checkPictures(copy.publish, photos.length - (toc ? 1 : 0), await coverCount(tx, edition.editionId, useEditionCover), 0, toc ? 1 : 0);
    const listing = await tx.listing.create({
      data: {
        storeId,
        bookId: edition.bookId,
        editionId: edition.editionId,
        condition: copy.condition,
        priceXaf: copy.priceXaf,
        description: copy.description ?? null,
        // The language it is written in (story 12-04), only with a description.
        descriptionLang: copy.description ? writtenIn : null,
        sellerRef: copy.sellerRef ?? null,
        status: copy.publish ? 'PUBLISHED' : 'DRAFT',
        publishedAt: copy.publish ? new Date() : null,
        photoUrl: mainPhotoUrl(photos, main, toc),
        useEditionCover,
      },
    });
    const quantity = await openingBalance(tx, { listingId: listing.id, storeId }, copy.quantity ?? QUANTITY_MIN, actorId);
    if (photos.length)
      await tx.listingPhoto.createMany({
        data: photos.map((photo, position) => ({
          listingId: listing.id,
          uploadId: photo.uploadId,
          position,
          url: photo.url,
          isMain: photo.uploadId === main,
          kind: photo.uploadId === toc ? TABLE_OF_CONTENTS : 'PHOTO',
        })),
      });
    return { listing, photos, quantity };
  }
}
