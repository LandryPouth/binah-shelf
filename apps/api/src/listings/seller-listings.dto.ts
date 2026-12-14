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
import { PlainText } from '../common/text-guard/plain-text.decorator.js';
import { BookFieldsDto, OtherTitleDto } from '../catalog/public/index.js';
import { BookCondition, BookFormat, ListingStatus, Rayon } from '../generated/prisma/enums.js';
import { STOCK_STATES, type StockState } from '../inventory/public/index.js';
import {
  DESCRIPTION_MAX,
  ListingText,
  PHOTOS_MAX,
  PRICE_MAX_XAF,
  PRICE_MIN_XAF,
  QUANTITY_MAX,
  QUANTITY_MIN,
  SELLER_REF_MAX,
  tidyText,
} from './listing-rules.js';
import { SHOWN_STATUSES, type ShownStatus } from './listing-status.js';

/**
 * The copy itself (section 02 « Votre exemplaire », story 04-02; 04-07): no shop, no status: the
 * shop is the caller's, the status follows `publish`. Unknown fields are refused (the global
 * pipe). Every rule is checked here, before any write.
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

  @ApiProperty({ required: false, minimum: QUANTITY_MIN, maximum: QUANTITY_MAX, example: 1, description: 'The opening quantity, 1 when left out (story 04-07), 1–999 (story 05-01): written as its opening stock movement; later changes are stock movements (POST /v1/seller/listings/{id}/stock-movements)' })
  @ValidateIf((_: ListingCopyDto, value: unknown) => value !== undefined)
  @IsInt()
  @Min(QUANTITY_MIN)
  @Max(QUANTITY_MAX)
  quantity?: number;

  @ApiProperty({
    required: false,
    maxLength: DESCRIPTION_MAX,
    example: 'Coin inférieur corné, couverture légèrement pâlie',
    description: '« Votre description (facultatif) », trimmed, for every condition (story 04-07). Empty is none; null is refused',
  })
  @Transform(tidyText)
  @ValidateIf((_: ListingCopyDto, value: unknown) => value !== undefined)
  @ListingText(DESCRIPTION_MAX)
  @PlainText({ max: DESCRIPTION_MAX })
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
    description:
      "The copy's photos in order (story 04-03): ready uploads of the caller's shop (`POST /v1/seller/photo-uploads`), on no other listing. Between 1 and 6 pictures to publish, whatever the condition, the edition's cover counting as one when `useEditionCover` keeps it (story 15-01: 400 `PHOTO_REQUIRED` with none, `VALIDATION_FAILED` `picturesWithCover` past 6). The main photo is `mainUploadId`, else the first (story 15-02)",
  })
  @ValidateIf((_: CreateListingDto, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(PHOTOS_MAX)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  photoUploadIds?: string[];

  @ApiProperty({
    required: false,
    format: 'uuid',
    description: "« Photo principale » (story 15-02): one of `photoUploadIds`, else 400 `MAIN_PHOTO_NOT_IN_PHOTOS`. Left out: none chosen, the first photo is the main one",
  })
  @ValidateIf((_: CreateListingDto, value: unknown) => value !== undefined)
  @IsUUID('all')
  mainUploadId?: string;

  @ApiProperty({
    required: false,
    format: 'uuid',
    description:
      "« Table des matières (si possible) » (story 11-05, owner decision 5): one more ready upload of the shop, not in `photoUploadIds`, stored as the copy's last photo, marked as its table of contents. Optional: a copy publishes without it, and it never stands for the photo `PHOTO_REQUIRED` asks. It counts among the 6 pictures (`VALIDATION_FAILED` `picturesWithCover` past 6). It is the main photo only if `mainUploadId` names it",
  })
  @ValidateIf((_: CreateListingDto, value: unknown) => value !== undefined)
  @IsUUID('all')
  tableOfContentsUploadId?: string;

  @ApiProperty({
    required: false,
    description:
      '« Utiliser cette couverture » (story 15-01): with no photo of its own the copy shows its edition\'s cover, and may be published with it alone while that cover is FOUND (`GET /v1/seller/editions/cover`). false when left out',
  })
  @ValidateIf((_: unknown, value: unknown) => value !== undefined)
  @IsBoolean()
  useEditionCover?: boolean;

  @ApiProperty({ description: 'true: PUBLISHED now, public at once (no book sheet is reviewed, story 04-08); false: DRAFT (« Garder en brouillon »)' })
  @IsBoolean()
  publish: boolean;
}

/**
 * « Publier sur ma vitrine » or « Garder en brouillon » (story 04-07, one form): the book as the
 * shop typed it or tapped it, and its copy. The API finds or creates the work and the edition
 * (`resolveBook` of catalog), then the copy, in one transaction. `editionId` is no longer taken.
 */
export class CreateListingDto extends ListingCopyDto {
  @ApiProperty({ type: BookFieldsDto, description: '« Le livre »: title and author required, the rest optional' })
  @IsObject()
  @ValidateNested()
  @Type(() => BookFieldsDto)
  book: BookFieldsDto;

  @ApiProperty({
    required: false,
    format: 'uuid',
    description: 'The suggestion tapped (`GET /v1/seller/editions`): a hint only; the copy joins it when `book` is as that edition has it, else the rules of `book` apply',
  })
  @ValidateIf((_: CreateListingDto, value: unknown) => value !== undefined)
  @IsUUID()
  fromEditionId?: string;

  @ApiProperty({
    required: false,
    type: OtherTitleDto,
    nullable: true,
    description: '« Ce livre existe aussi en anglais sous le titre… » (story 15-03): the title it was published under in another language, published at once as one of the book\'s titles, vouched for by this copy; null: none (an edit drops the copy\'s). 400 ALIAS_SAME_AS_TITLE when it is the book\'s own title',
  })
  @ValidateIf((_: object, value: unknown) => value !== undefined && value !== null)
  @IsObject()
  @ValidateNested()
  @Type(() => OtherTitleDto)
  otherTitle?: OtherTitleDto | null;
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

/**
 * A change to one of the caller's copies (story 04-06, `PATCH /v1/seller/listings/{id}`): only
 * the fields sent change, with the rules of `POST /v1/seller/listings`. `description` and
 * `sellerRef`: null clears them. `photoUploadIds`: the whole new list in order, the copy's own
 * photos (`MyListing.photos[].id`) and new ready uploads; a photo left out is removed and
 * destroyed. `book` (story 04-07, any status): the book's fields as the form shows them; the
 * copy may move to another work or edition, keeping its id. No quantity (epic 05), no status
 * (`/publish`, `/withdraw`).
 */
export class UpdateListingDto {
  @ApiProperty({ required: false, type: BookFieldsDto, description: '« Le livre », whole: found or created with the rules of `POST`; the emptied work or edition a shop made is deleted' })
  @ValidateIf((_: UpdateListingDto, value: unknown) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => BookFieldsDto)
  book?: BookFieldsDto;

  @ApiProperty({ required: false, format: 'uuid', description: 'With `book`: the suggestion tapped, a hint only' })
  @ValidateIf((_: UpdateListingDto, value: unknown) => value !== undefined)
  @IsUUID()
  fromEditionId?: string;

  @ApiProperty({
    required: false,
    type: OtherTitleDto,
    nullable: true,
    description: '« Ce livre existe aussi en anglais sous le titre… » (story 15-03): the title it was published under in another language, published at once as one of the book\'s titles, vouched for by this copy; null: none (an edit drops the copy\'s). 400 ALIAS_SAME_AS_TITLE when it is the book\'s own title',
  })
  @ValidateIf((_: object, value: unknown) => value !== undefined && value !== null)
  @IsObject()
  @ValidateNested()
  @Type(() => OtherTitleDto)
  otherTitle?: OtherTitleDto | null;

  @ApiProperty({ required: false, enum: BookCondition, enumName: 'BookCondition' })
  @ValidateIf((_: UpdateListingDto, value: unknown) => value !== undefined)
  @IsEnum(BookCondition)
  condition?: BookCondition;

  @ApiProperty({ required: false, minimum: PRICE_MIN_XAF, maximum: PRICE_MAX_XAF, example: 3000, description: 'Whole francs CFA; live at once on a published copy' })
  @ValidateIf((_: UpdateListingDto, value: unknown) => value !== undefined)
  @IsInt()
  @Min(PRICE_MIN_XAF)
  @Max(PRICE_MAX_XAF)
  priceXaf?: number;

  @ApiProperty({
    required: false,
    type: String,
    nullable: true,
    maxLength: DESCRIPTION_MAX,
    description: '« Votre description », trimmed; null clears it; blank is left unchanged',
  })
  @Transform(tidyText)
  @ValidateIf((_: UpdateListingDto, value: unknown) => value !== undefined && value !== null)
  @ListingText(DESCRIPTION_MAX)
  @PlainText({ max: DESCRIPTION_MAX })
  description?: string | null;

  @ApiProperty({ required: false, type: String, nullable: true, maxLength: SELLER_REF_MAX, description: '« Votre référence », trimmed; null clears it' })
  @Transform(tidyText)
  @ValidateIf((_: UpdateListingDto, value: unknown) => value !== undefined && value !== null)
  @ListingText(SELLER_REF_MAX)
  sellerRef?: string | null;

  @ApiProperty({
    required: false,
    type: [String],
    format: 'uuid',
    maxItems: PHOTOS_MAX,
    description: 'The new list of photos in order: the copy\'s own (`photos[].id`) and new ready uploads of the shop. The current main photo stays main if it stays, and the choice is cleared if it is removed (story 15-02)',
  })
  @ValidateIf((_: UpdateListingDto, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(PHOTOS_MAX)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  photoUploadIds?: string[];

  @ApiProperty({
    required: false,
    type: String,
    nullable: true,
    format: 'uuid',
    description:
      '« Photo principale » (story 15-02): one of the photos the copy has after this change (`photoUploadIds` when sent, else its current ones), else 400 `MAIN_PHOTO_NOT_IN_PHOTOS`; null: no choice, the first photo is the main one. Left out: the current choice is kept while its photo stays',
  })
  @ValidateIf((_: UpdateListingDto, value: unknown) => value !== undefined && value !== null)
  @IsUUID('all')
  mainUploadId?: string | null;

  @ApiProperty({
    required: false,
    description:
      '« Utiliser cette couverture » (story 15-01): with no photo of its own the copy shows its edition\'s cover, and may be published with it alone while that cover is FOUND (`GET /v1/seller/editions/cover`). unchanged when left out',
  })
  @ValidateIf((_: unknown, value: unknown) => value !== undefined)
  @IsBoolean()
  useEditionCover?: boolean;
}

export class MyListingBookDto {
  @ApiProperty({ example: 'ville-cruelle' }) slug: string;
  @ApiProperty({ example: 'Ville cruelle' }) title: string;
  @ApiProperty({ example: 'Eza Boto' }) author: string;
  @ApiProperty({ type: String, nullable: true, example: 'fr' }) language: string | null;
  @ApiProperty({ enum: Rayon, enumName: 'Rayon', nullable: true }) rayon: Rayon | null;
}

/** The copy's edition: its label, and what the edit view shows of it (story 04-07). */
export class MyListingEditionDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ type: String, nullable: true, example: 'Présence Africaine' }) publisher: string | null;
  @ApiProperty({ enum: BookFormat, enumName: 'BookFormat', nullable: true }) format: BookFormat | null;
  @ApiProperty({ type: Number, nullable: true, example: 1971 }) publishedYear: number | null;
  @ApiProperty({ type: String, nullable: true, description: 'ISBN-13; null when it has none' }) isbn: string | null;
  @ApiProperty({ type: Number, nullable: true }) pages: number | null;
}

export class MyListingPhotoDto {
  @ApiProperty({ format: 'uuid', description: 'The upload, to keep it in `photoUploadIds`' }) id: string;
  @ApiProperty() url: string;
  @ApiProperty({ description: 'Chosen by the seller as « Photo principale » (story 15-02); none chosen: the first photo is the main one' })
  isMain: boolean;
  @ApiProperty({ description: '« Table des matières » (story 11-05): kept as such while it stays in `photoUploadIds`, always last' })
  tableOfContents: boolean;
}

/** Why the owner removed a copy (story 10-04), as he typed it: shown to its seller only. */
export class ListingRemovalDto {
  @ApiProperty({ example: 'Photos d’un autre exemplaire.' }) reason: string;
  @ApiProperty({ type: String, format: 'date-time' }) removedAt: string;
}

/** One of the caller's copies in « Mes livres » (story 04-06): what the row and the edit view show. */
export class MyListingDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: ListingStatus, enumName: 'ListingStatus' }) status: ListingStatus;
  @ApiProperty({
    enum: SHOWN_STATUSES,
    enumName: 'MyListingState',
    description:
      'DRAFT « Brouillon »; ONLINE « En ligne »; SOLD_OUT « Épuisé » (published, nothing available: on hand 0, or every copy held for a checkout, story 05-02); WITHDRAWN « Retiré »; REMOVED « Retiré par Binah Shelf » (story 10-04: every seller write is 409 LISTING_REMOVED)',
  })
  state: ShownStatus;
  @ApiProperty({ enum: BookCondition, enumName: 'BookCondition' }) condition: BookCondition;
  @ApiProperty({ example: 2500 }) priceXaf: number;
  @ApiProperty({ example: 1, description: 'On hand; read only here, changed by a stock movement (story 05-01)' }) quantity: number;
  @ApiProperty({ example: 0, minimum: 0, description: 'Held for a checkout (story 05-02), « Réservé » « n · paiement en cours »; at most `quantity`. A correction may not go below it (409 STOCK_RESERVED)' })
  reservedQuantity: number;
  @ApiProperty({ example: 1, minimum: 0, maximum: 99, description: '« Alerte stock bas à » (story 05-04): 0 = never; changed by PUT /v1/seller/listings/{id}/stock-threshold' })
  lowStockThreshold: number;
  @ApiProperty({
    enum: STOCK_STATES,
    enumName: 'StockState',
    description:
      'Where its stock stands (story 05-04), the definition the summary counts: LOW « Stock bas » (published, threshold above 0, some on hand, available at or below the threshold); SOLD_OUT « Épuisé » (published, none on hand); IN_STOCK; OFF_SALE (a draft or a withdrawn copy)',
  })
  stockState: StockState;
  @ApiProperty({ type: String, nullable: true }) description: string | null;
  @ApiProperty({ type: String, nullable: true }) sellerRef: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'Its first publication; null for a draft never published' }) publishedAt: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: string;
  @ApiProperty({ description: '« Supprimer » is offered: a draft never published (readers never saw it), whose stock was never corrected (story 05-01: its history is kept)' }) deletable: boolean;
  @ApiProperty({ type: MyListingBookDto }) book: MyListingBookDto;
  @ApiProperty({ type: MyListingEditionDto }) edition: MyListingEditionDto;
  @ApiProperty({ type: [MyListingPhotoDto], description: 'In order, the first the main one' }) photos: MyListingPhotoDto[];
  @ApiProperty({ type: OtherTitleDto, nullable: true, description: 'The other-language title this copy vouches for (story 15-03), while it is live' })
  otherTitle: OtherTitleDto | null;
  @ApiProperty({ description: '« Utiliser cette couverture » (story 15-01): the seller keeps the edition\'s cover' }) useEditionCover: boolean;
  @ApiProperty({ type: ListingRemovalDto, nullable: true, description: 'Why the owner removed it (story 10-04); null unless REMOVED' })
  removal: ListingRemovalDto | null;
}

export class MyListingsDto {
  @ApiProperty({ type: [MyListingDto], description: 'Every copy of the caller\'s shop, newest first, unpaged' }) items: MyListingDto[];
}

export class PriceRangeQueryDto {
  @ApiProperty({ enum: BookCondition, enumName: 'BookCondition' })
  @IsEnum(BookCondition)
  condition: BookCondition;
}

export class PriceRangeValueDto {
  @ApiProperty({ example: 2000 }) minXaf: number;
  @ApiProperty({ example: 3500 }) maxXaf: number;
}

/** « Autres « bon état » : 2 000 – 3 500 F » (story 04-06). */
export class PriceRangeDto {
  @ApiProperty({
    type: PriceRangeValueDto,
    nullable: true,
    description: 'The lowest and highest price of the work (every edition, story 04-07) in this condition in 3 or more other approved shops (published, in stock); null below 3 shops',
  })
  range: PriceRangeValueDto | null;
}

export const EDITION_COVER_STATUSES = ['FOUND', 'PENDING', 'NONE', 'UNKNOWN'] as const;

/** « Couverture de l'édition » (story 15-01, 15-08): the cover of the ISBN typed in the form. */
export class EditionCoverDto {
  @ApiProperty({
    enum: EDITION_COVER_STATUSES,
    enumName: 'EditionCoverStatus',
    description:
      'FOUND: a valid cover, in the catalogue (`url`, at Cloudinary) or fetched and held until a copy is published (`previewUrl`); PENDING: fetched in the background, ask again (the studio polls `…/cover/state`); NONE: none valid (photos required); UNKNOWN: not known now (the source failed twice, or none set): photos required, ask again later',
  })
  status: (typeof EDITION_COVER_STATUSES)[number];
  @ApiProperty({ type: String, nullable: true, description: 'The catalogue\'s cover at Cloudinary (never the source\'s own URL); null unless FOUND and in the catalogue' })
  url: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Story 15-08: the held cover\'s image, on this API (`/v1/seller/editions/cover/preview?isbn=`, sellers only); null unless FOUND and not yet in the catalogue',
  })
  previewUrl: string | null;
}

