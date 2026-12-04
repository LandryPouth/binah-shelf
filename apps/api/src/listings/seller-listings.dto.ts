import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsEnum, IsInt, IsUUID, Max, Min, ValidateIf } from 'class-validator';
import { BookCondition, ListingStatus } from '../generated/prisma/enums.js';
import {
  DEFECTS_REQUIRED_FOR,
  DESCRIPTION_MAX,
  ListingText,
  PHOTO_OPTIONAL_FOR,
  PHOTOS_MAX,
  PRICE_MAX_XAF,
  PRICE_MIN_XAF,
  QUANTITY_MAX,
  QUANTITY_MIN,
  SELLER_REF_MAX,
  tidyText,
} from './listing-rules.js';

/**
 * « Publier sur ma vitrine » or « Garder en brouillon » (story 04-02). No shop, no status, no
 * book in the body: the shop is the caller's, the status follows `publish`, the work follows the
 * edition. Unknown fields are refused (the global pipe). Every rule is checked here, before any write.
 */
export class CreateListingDto {
  @ApiProperty({ format: 'uuid', description: 'The edition this copy is (`GET /v1/seller/editions`)' })
  @IsUUID()
  editionId: string;

  @ApiProperty({ enum: BookCondition, enumName: 'BookCondition' })
  @IsEnum(BookCondition)
  condition: BookCondition;

  @ApiProperty({ minimum: PRICE_MIN_XAF, maximum: PRICE_MAX_XAF, example: 2500, description: 'Whole francs CFA' })
  @IsInt()
  @Min(PRICE_MIN_XAF)
  @Max(PRICE_MAX_XAF)
  priceXaf: number;

  @ApiProperty({ minimum: QUANTITY_MIN, maximum: QUANTITY_MAX, example: 1, description: 'The opening quantity; changes wait for epic 05' })
  @IsInt()
  @Min(QUANTITY_MIN)
  @Max(QUANTITY_MAX)
  quantity: number;

  @ApiProperty({
    required: false,
    maxLength: DESCRIPTION_MAX,
    example: 'Coin inférieur corné, couverture légèrement pâlie',
    description: `« Défauts à signaler », trimmed; required when the condition is ${DEFECTS_REQUIRED_FOR}. Empty is none; null is refused`,
  })
  @Transform(tidyText)
  // Left out (or blank) is none, except for a copy whose defects must be written.
  @ValidateIf((dto: CreateListingDto, value: unknown) => value !== undefined || dto.condition === DEFECTS_REQUIRED_FOR)
  @ListingText(DESCRIPTION_MAX)
  description?: string;

  @ApiProperty({ required: false, maxLength: SELLER_REF_MAX, example: 'RAYON-B3', description: '« Votre référence », trimmed; never shown to a reader. Empty is none' })
  @Transform(tidyText)
  @ValidateIf((_: CreateListingDto, value: unknown) => value !== undefined)
  @ListingText(SELLER_REF_MAX)
  sellerRef?: string;

  @ApiProperty({
    required: false,
    type: [String],
    format: 'uuid',
    maxItems: PHOTOS_MAX,
    description: `The copy's photos in order, the first the main one (story 04-03): ready uploads of the caller's shop (\`POST /v1/seller/photo-uploads\`), on no other listing. At least one to publish, unless the condition is ${PHOTO_OPTIONAL_FOR}`,
  })
  @ValidateIf((_: CreateListingDto, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(PHOTOS_MAX)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  photoUploadIds?: string[];

  @ApiProperty({ description: 'true: PUBLISHED now; false: DRAFT (« Garder en brouillon »)' })
  @IsBoolean()
  publish: boolean;
}

export class SellerListingBookDto {
  @ApiProperty({ example: 'ville-cruelle' }) slug: string;
  @ApiProperty({ example: 'Ville cruelle' }) title: string;
}

/** A copy as its seller sees it: their reference included (never in a reader's answer). */
export class SellerListingDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: ListingStatus, enumName: 'ListingStatus' }) status: ListingStatus;
  @ApiProperty({ enum: BookCondition, enumName: 'BookCondition' }) condition: BookCondition;
  @ApiProperty({ example: 2500 }) priceXaf: number;
  @ApiProperty({ example: 1 }) quantity: number;
  @ApiProperty({ type: String, nullable: true }) description: string | null;
  @ApiProperty({ type: String, nullable: true }) sellerRef: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'null for a draft' }) publishedAt: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: string;
  @ApiProperty({ type: SellerListingBookDto, description: 'The work, for the link to its page' }) book: SellerListingBookDto;
  @ApiProperty({ type: [String], description: 'Its photos’ delivery URLs in order, the first the main one (story 04-03)' }) photos: string[];
}

/** The caller's approved shop, as the form's preview names it. */
export class ListingShopDto {
  @ApiProperty({ example: 'page-237' }) slug: string;
  @ApiProperty({ example: 'Page 237' }) name: string;
}
