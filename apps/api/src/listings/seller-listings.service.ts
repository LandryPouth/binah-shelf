import { HttpStatus, Injectable } from '@nestjs/common';
import { editionOfWork, readSearchQuery, SellerEditionsService, type SellerEditionDto } from '../catalog/public/index.js';
import { ApiError } from '../common/errors/api-error.js';
import { ImageHost } from '../common/images/image-host.js';
import type { SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ownApprovedShop, type OwnApprovedShop } from '../shops/public/index.js';
import { attachablePhotos, photoRequired } from './listing-photos.js';
import { PHOTO_OPTIONAL_FOR } from './listing-rules.js';
import type { CreateListingDto, SellerListingDto } from './seller-listings.dto.js';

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

  /** « Quel livre ? »: the catalogue's editions matching `q`, for a seller of an approved shop. */
  async findEditions(user: SessionUser, q: unknown): Promise<SellerEditionDto[]> {
    await this.shop(user);
    const query = readSearchQuery(q);
    if (!query) throw new ApiError(HttpStatus.BAD_REQUEST, 'INVALID_QUERY', 'Tapez un titre, un auteur ou un ISBN.');
    return this.editions.find(query);
  }

  /**
   * One copy of `dto.editionId` in the caller's approved shop: PUBLISHED now, or a DRAFT. The
   * shop's approval is read in the same transaction as the write (`FOR SHARE`), so a shop losing
   * it meanwhile adds nothing. Not idempotent: a double tap is two copies (recorded risk).
   * Its photos (story 04-03) are the shop's ready uploads in the order given, written in the same
   * transaction; the first is `photoUrl`. A used copy is published only with one (`PHOTO_REQUIRED`).
   */
  create(user: SessionUser, dto: CreateListingDto): Promise<SellerListingDto> {
    return this.prisma.$transaction(async (tx) => {
      const shop = await ownApprovedShop(tx, user.id);
      const edition = await editionOfWork(tx, dto.editionId);
      if (!edition) throw editionNotFound();
      const photos = await attachablePhotos(tx, this.images, shop.id, dto.photoUploadIds ?? []);
      if (dto.publish && dto.condition !== PHOTO_OPTIONAL_FOR && photos.length === 0) throw photoRequired();
      const listing = await tx.listing.create({
        data: {
          storeId: shop.id,
          bookId: edition.bookId,
          editionId: edition.editionId,
          condition: dto.condition,
          priceXaf: dto.priceXaf,
          quantity: dto.quantity,
          description: dto.description ?? null,
          sellerRef: dto.sellerRef ?? null,
          status: dto.publish ? 'PUBLISHED' : 'DRAFT',
          publishedAt: dto.publish ? new Date() : null,
          photoUrl: photos[0]?.url ?? null,
        },
      });
      if (photos.length)
        await tx.listingPhoto.createMany({
          data: photos.map((photo, position) => ({ listingId: listing.id, uploadId: photo.uploadId, position, url: photo.url })),
        });
      return {
        id: listing.id,
        status: listing.status,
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
}
