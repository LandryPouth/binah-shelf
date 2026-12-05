import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsObject,
  IsUUID,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { ProposedEditionDto, ProposedWorkDto, SellerEditionDto } from '../catalog/public/index.js';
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
 * The copy itself (section 02 « Votre exemplaire », story 04-02): no shop, no status, no book:
 * the shop is the caller's, the status follows `publish`, the work follows the edition. Unknown
 * fields are refused (the global pipe). Every rule is checked here, before any write.
 */
export class ListingCopyDto {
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
  @ValidateIf((dto: ListingCopyDto, value: unknown) => value !== undefined || dto.condition === DEFECTS_REQUIRED_FOR)
  @ListingText(DESCRIPTION_MAX)
  description?: string;

  @ApiProperty({ required: false, maxLength: SELLER_REF_MAX, example: 'RAYON-B3', description: '« Votre référence », trimmed; never shown to a reader. Empty is none' })
  @Transform(tidyText)
  @ValidateIf((_: ListingCopyDto, value: unknown) => value !== undefined)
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

  @ApiProperty({ description: 'true: PUBLISHED now (public at once, or « En attente de vérification » on a reference not yet approved); false: DRAFT (« Garder en brouillon »)' })
  @IsBoolean()
  publish: boolean;
}

/** « Publier sur ma vitrine » or « Garder en brouillon » (story 04-02): a copy of an edition the seller may see. */
export class CreateListingDto extends ListingCopyDto {
  @ApiProperty({ format: 'uuid', description: 'The edition this copy is (`GET /v1/seller/editions`): approved, or proposed by the caller\'s shop' })
  @IsUUID()
  editionId: string;
}

/**
 * « Pas dans le catalogue ? Créer la fiche du livre » (story 04-04): a reference the caller's shop
 * proposes, with the copy it is made for, in one request. Exactly one of `work` (a new book) and
 * `workId` (« Une autre édition de ce livre », an approved work).
 */
export class ProposeEditionDto {
  @ApiProperty({ required: false, type: ProposedWorkDto, description: 'A new book: its work. Not with `workId`' })
  @ValidateIf((_: ProposeEditionDto, value: unknown) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => ProposedWorkDto)
  work?: ProposedWorkDto;

  @ApiProperty({ required: false, format: 'uuid', description: '« Une autre édition de ce livre »: an approved work (`SellerEdition.workId`). Not with `work`' })
  @ValidateIf((_: ProposeEditionDto, value: unknown) => value !== undefined)
  @IsUUID()
  workId?: string;

  @ApiProperty({ required: false, type: ProposedEditionDto, description: 'The edition; every field optional' })
  @ValidateIf((_: ProposeEditionDto, value: unknown) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => ProposedEditionDto)
  edition?: ProposedEditionDto;

  @ApiProperty({ required: false, description: '« Ce n\'est pas celui-ci »: the similar references were seen; create anyway' })
  @ValidateIf((_: ProposeEditionDto, value: unknown) => value !== undefined)
  @IsBoolean()
  notADuplicate?: boolean;

  @ApiProperty({ type: ListingCopyDto, description: 'The seller\'s copy, with the rules of `POST /v1/seller/listings`' })
  @IsObject()
  @ValidateNested()
  @Type(() => ListingCopyDto)
  copy: ListingCopyDto;
}

export class SellerListingBookDto {
  @ApiProperty({ example: 'ville-cruelle' }) slug: string;
  @ApiProperty({ example: 'Ville cruelle' }) title: string;
}

/** A copy as its seller sees it: their reference included (never in a reader's answer). */
export class SellerListingDto {
  @ApiProperty({ description: 'PUBLISHED on a reference Binah Shelf has not approved yet: « En attente de vérification », public by itself once approved (story 04-04)' })
  waitingReview: boolean;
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

/** The copy of a proposal: no book (an ISBN under review names none). */
export class ProposedListingDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: ListingStatus, enumName: 'ListingStatus' }) status: ListingStatus;
  @ApiProperty({ description: 'true for a published copy: « En attente de vérification »' }) waitingReview: boolean;
}

/**
 * What a proposal answers (story 04-04). `PROPOSED`: the new pending reference and the copy.
 * `ISBN_UNDER_REVIEW`: the ISBN is already a reference another shop proposed, still under review
 * (decided by the human on 02/12/2026): the copy is attached to it and waits; nothing of that
 * reference is said, neither its shop nor its title, author or other fields.
 */
export class EditionProposalDto {
  @ApiProperty({ enum: ['PROPOSED', 'ISBN_UNDER_REVIEW'], enumName: 'EditionProposalOutcome' })
  outcome: 'PROPOSED' | 'ISBN_UNDER_REVIEW';

  @ApiProperty({ type: SellerEditionDto, nullable: true, description: 'The proposed reference (PENDING_REVIEW); null for ISBN_UNDER_REVIEW' })
  edition: SellerEditionDto | null;

  @ApiProperty({ type: ProposedListingDto })
  listing: ProposedListingDto;
}
