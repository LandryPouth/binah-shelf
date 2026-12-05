import { HttpStatus, Injectable } from '@nestjs/common';
import {
  editionOfWork,
  type EditionOfWork,
  type EditionPatchDto,
  patchPendingEdition,
  proposeEdition,
  readSearchQuery,
  referenceDecided,
  SellerEditionsService,
  type SellerEditionDto,
  type SharedWithOtherShops,
} from '../catalog/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { ImageHost } from '../common/images/image-host.js';
import { Prisma } from '../generated/prisma/client.js';
import type { SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedShop, type OwnApprovedShop } from '../shops/public/index.js';
import { attachablePhotos, photoRequired } from './listing-photos.js';
import { PHOTO_OPTIONAL_FOR } from './listing-rules.js';
import type { CreateListingDto, EditionProposalDto, ListingCopyDto, ProposeEditionDto, SellerListingDto } from './seller-listings.dto.js';

/**
 * `work` run in a transaction, once more when it lost a race on a unique index (P2002): two
 * sellers proposing the same ISBN, or two new works with the same slug, at the same instant. The
 * second run reads what the first one wrote (an ISBN then forces its edition).
 */
async function retriedOnce<T>(prisma: PrismaService, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  try {
    return await prisma.$transaction(work);
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
    return prisma.$transaction(work);
  }
}

const editionNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'EDITION_NOT_FOUND', 'Ce livre est introuvable dans le catalogue.');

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
  ) {}

  /** The caller's approved shop, or 403 `SHOP_NOT_APPROVED`. */
  shop(user: SessionUser): Promise<OwnApprovedShop> {
    return this.prisma.$transaction((tx) => ownApprovedShop(tx, user.id));
  }

  /** « Quel livre ? »: the editions matching `q` a seller of the caller's approved shop may see (its own pending ones included, story 04-04). */
  async findEditions(user: SessionUser, q: unknown): Promise<SellerEditionDto[]> {
    const shop = await this.shop(user);
    const query = readSearchQuery(q);
    if (!query) throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_QUERY', 'Tapez un titre, un auteur ou un ISBN.');
    return this.editions.find(query, shop.id);
  }

  /**
   * One copy of `dto.editionId` in the caller's approved shop: PUBLISHED now, or a DRAFT. The
   * edition must be one the shop may see (approved, or its own pending one, story 04-04). The
   * shop's approval is read in the same transaction as the write (`FOR SHARE`), so a shop losing
   * it meanwhile adds nothing. Not idempotent: a double tap is two copies (recorded risk).
   * Its photos (story 04-03) are the shop's ready uploads in the order given, written in the same
   * transaction; the first is `photoUrl`. A used copy is published only with one (`PHOTO_REQUIRED`).
   * A pending reference decided by the desk meanwhile answers 409 `REFERENCE_DECIDED` (review
   * 04-05, P2-3: `editionOfWork` locks it; the foreign key's own failure is caught the same way).
   */
  async create(user: SessionUser, dto: CreateListingDto): Promise<SellerListingDto> {
    try {
      return await this.createCopy(user, dto);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') throw referenceDecided();
      throw error;
    }
  }

  private createCopy(user: SessionUser, dto: CreateListingDto): Promise<SellerListingDto> {
    return this.prisma.$transaction(async (tx) => {
      const shop = await ownApprovedShop(tx, user.id);
      const edition = await editionOfWork(tx, dto.editionId, shop.id);
      if (!edition) throw editionNotFound();
      const { listing, photos } = await this.writeCopy(tx, shop.id, edition, dto);
      return {
        id: listing.id,
        status: listing.status,
        waitingReview: listing.status === 'PUBLISHED' && edition.waitingReview,
        condition: listing.condition,
        priceXaf: listing.priceXaf,
        quantity: listing.quantity,
        description: listing.description,
        sellerRef: listing.sellerRef,
        publishedAt: listing.publishedAt?.toISOString() ?? null,
        createdAt: listing.createdAt.toISOString(),
        book: { slug: edition.bookSlug, title: edition.title },
        photos: photos.map((photo) => photo.url),
      };
    });
  }

  /**
   * « Pas dans le catalogue ? » (story 04-04): the caller's approved shop proposes a reference and
   * lists its copy of it, in one transaction (`proposeEdition` of `catalog/public` decides the
   * reference: ISBN, similar references, pending). Published, the copy waits « En attente de
   * vérification » and is public by itself once Binah Shelf approves the reference; a draft stays
   * a draft. When the ISBN is another shop's pending reference, the copy goes to it and the answer
   * names nothing of it.
   */
  propose(user: SessionUser, dto: ProposeEditionDto): Promise<EditionProposalDto> {
    return retriedOnce(this.prisma, async (tx) => {
      const shop = await ownApprovedShop(tx, user.id);
      const proposed = await proposeEdition(tx, shop.id, {
        workId: dto.workId,
        work: dto.work,
        edition: dto.edition ?? {},
        notADuplicate: dto.notADuplicate ?? false,
      });
      const { listing } = await this.writeCopy(tx, shop.id, proposed.target, dto.copy);
      const copy = { id: listing.id, status: listing.status, waitingReview: listing.status === 'PUBLISHED' };
      return proposed.kind === 'proposed'
        ? { outcome: 'PROPOSED', edition: proposed.edition, listing: copy }
        : { outcome: 'ISBN_UNDER_REVIEW', edition: null, listing: copy };
    });
  }

  /** `PATCH /v1/seller/editions/{id}`: the caller's shop corrects the reference it proposed, while it waits (story 04-04). */
  correctEdition(user: SessionUser, editionId: string, patch: EditionPatchDto): Promise<SellerEditionDto> {
    return retriedOnce(this.prisma, async (tx) => {
      const shop = await ownApprovedShop(tx, user.id);
      return patchPendingEdition(tx, shop.id, editionId, patch, copiedByOtherShops);
    });
  }

  /**
   * The copy `copy` of `edition` in the shop `storeId`, inside `tx`, with its photos (story 04-03):
   * the shop's ready uploads in the order given, the first one `photoUrl`; a used copy is
   * published only with one (`PHOTO_REQUIRED`), a proposed reference's copy too.
   */
  private async writeCopy(tx: Prisma.TransactionClient, storeId: string, edition: EditionOfWork, copy: ListingCopyDto) {
    const photos = await attachablePhotos(tx, this.images, storeId, copy.photoUploadIds ?? []);
    if (copy.publish && copy.condition !== PHOTO_OPTIONAL_FOR && photos.length === 0) throw photoRequired();
    const listing = await tx.listing.create({
      data: {
        storeId,
        bookId: edition.bookId,
        editionId: edition.editionId,
        condition: copy.condition,
        priceXaf: copy.priceXaf,
        quantity: copy.quantity,
        description: copy.description ?? null,
        sellerRef: copy.sellerRef ?? null,
        status: copy.publish ? 'PUBLISHED' : 'DRAFT',
        publishedAt: copy.publish ? new Date() : null,
        photoUrl: photos[0]?.url ?? null,
      },
    });
    if (photos.length)
      await tx.listingPhoto.createMany({
        data: photos.map((photo, position) => ({ listingId: listing.id, uploadId: photo.uploadId, position, url: photo.url })),
      });
    return { listing, photos };
  }
}

/**
 * Whether a shop other than `proposerId` has a copy (any status) of `editionId`: read here, the
 * module that owns Listing, for the catalog's REFERENCE_SHARED rule (review 04-04).
 */
const copiedByOtherShops: SharedWithOtherShops = async (tx, editionId, proposerId) =>
  (await tx.listing.count({ where: { editionId, NOT: { storeId: proposerId } }, take: 1 })) > 0;
