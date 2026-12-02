import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, IsObject, IsString, Matches, ValidateIf, ValidateNested } from 'class-validator';
import { CharLength } from '../common/validation/char-length.js';
import { City, StoreActivityType, StoreSpeciality, StoreStatus } from '../generated/prisma/enums.js';
import { SHOP_ADDRESS_MAX, SHOP_DISTRICT_MAX, SHOP_NAME_MAX, SHOP_TAGLINE_MAX } from './shop-application.dto.js';
import { REVIEW_REASON_MAX, REVIEW_REASON_MIN } from './shop-review.dto.js';
import { STORE_ABOUT_MAX, STORE_CHANGE_FIELDS, STORE_HOURS_MAX, type StoreChangeField, tidyAbout } from './store-change.rules.js';

/** One line of plain text: trimmed, inner spaces and line breaks collapsed. */
const tidy = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value);
/** A text that may be cleared: `null` as an empty one, then tidied (`about` keeps its paragraphs). */
const tidyOrClear = ({ value }: { value: unknown }) => (value === null ? '' : tidy({ value }));
const aboutOrClear = ({ value }: { value: unknown }) => (value === null ? '' : typeof value === 'string' ? tidyAbout(value) : value);
const unique = ({ value }: { value: unknown }) => (Array.isArray(value) ? [...new Set(value)] : value);
/** No control or format character (zero-width, bidi override) once tidied. */
const PLAIN_TEXT = /^[^\p{Cc}\p{Cf}]*$/u;
/** `STORE_ABOUT_FORBIDDEN`'s complement: the line break is the one control character kept. */
const ABOUT_TEXT = /^(?:\n|[^\p{Cc}\p{Cf}])*$/u;
/** Left out, kept; `null` validated (and refused, or cleared where a field may be) like any value. */
const Optional = () => ValidateIf((_: object, value: unknown) => value !== undefined);

/**
 * The new values of a change request (story 03-07): any of the fields a reader reads, each by
 * the rules of the application (03-03). The slug, the owner, the status, the number are no field
 * here: an unknown field is refused (app.setup.ts). `about` and `hours` may be cleared (empty or
 * null); the other texts never are, nor the specialities emptied.
 */
export class StoreChangesDto {
  @ApiProperty({ required: false, example: 'Page 237', minLength: 1, maxLength: SHOP_NAME_MAX })
  @Optional()
  @Transform(tidy)
  @IsString()
  @CharLength(1, SHOP_NAME_MAX)
  @Matches(PLAIN_TEXT)
  name?: string;

  @ApiProperty({ required: false, minLength: 1, maxLength: SHOP_TAGLINE_MAX })
  @Optional()
  @Transform(tidy)
  @IsString()
  @CharLength(1, SHOP_TAGLINE_MAX)
  @Matches(PLAIN_TEXT)
  tagline?: string;

  @ApiProperty({ required: false, type: String, nullable: true, maxLength: STORE_ABOUT_MAX, description: '« À propos »: plain text, paragraphs kept. Empty or null clears it.' })
  @Optional()
  @Transform(aboutOrClear)
  @IsString()
  @CharLength(0, STORE_ABOUT_MAX)
  @Matches(ABOUT_TEXT)
  about?: string | null;

  @ApiProperty({ required: false, enum: City, enumName: 'City' })
  @Optional()
  @IsEnum(City)
  city?: City;

  @ApiProperty({ required: false, minLength: 1, maxLength: SHOP_DISTRICT_MAX })
  @Optional()
  @Transform(tidy)
  @IsString()
  @CharLength(1, SHOP_DISTRICT_MAX)
  @Matches(PLAIN_TEXT)
  district?: string;

  @ApiProperty({ required: false, minLength: 1, maxLength: SHOP_ADDRESS_MAX })
  @Optional()
  @Transform(tidy)
  @IsString()
  @CharLength(1, SHOP_ADDRESS_MAX)
  @Matches(PLAIN_TEXT)
  address?: string;

  @ApiProperty({ required: false, type: String, nullable: true, maxLength: STORE_HOURS_MAX, example: 'Lun – sam · 9 h – 19 h · dimanche fermé', description: '« Horaires »: one line. Empty or null clears it.' })
  @Optional()
  @Transform(tidyOrClear)
  @IsString()
  @CharLength(0, STORE_HOURS_MAX)
  @Matches(PLAIN_TEXT)
  hours?: string | null;

  @ApiProperty({ required: false, enum: StoreSpeciality, enumName: 'StoreSpeciality', isArray: true, description: 'At least one; duplicates collapsed.' })
  @Optional()
  @Transform(unique)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(Object.keys(StoreSpeciality).length)
  @IsEnum(StoreSpeciality, { each: true })
  specialities?: StoreSpeciality[];

  @ApiProperty({ required: false, enum: StoreActivityType, enumName: 'StoreActivityType' })
  @Optional()
  @IsEnum(StoreActivityType)
  activityType?: StoreActivityType;
}

/** `POST /v1/seller/store/change-requests`: the new values and « Pourquoi ce changement ? ». */
export class CreateStoreChangeRequestDto {
  @ApiProperty({ type: StoreChangesDto })
  @IsObject()
  @ValidateNested()
  @Type(() => StoreChangesDto)
  changes: StoreChangesDto;

  @ApiProperty({ minLength: REVIEW_REASON_MIN, maxLength: REVIEW_REASON_MAX, example: 'Nous avons déménagé' })
  @Transform(tidy)
  @IsString()
  @CharLength(REVIEW_REASON_MIN, REVIEW_REASON_MAX)
  @Matches(PLAIN_TEXT)
  reason: string;
}

/** `POST /v1/admin/store-change-requests/{id}/refuse`: the reason the seller reads, required. */
export class RefuseStoreChangeDto {
  @ApiProperty({ minLength: REVIEW_REASON_MIN, maxLength: REVIEW_REASON_MAX, example: 'Le nouveau nom ressemble trop à une autre boutique.' })
  @Transform(tidy)
  @IsString()
  @CharLength(REVIEW_REASON_MIN, REVIEW_REASON_MAX)
  @Matches(PLAIN_TEXT)
  reason: string;
}

/** The changed fields of a request with their proposed values; a field absent is unchanged. */
export class ProposedChangesDto {
  @ApiProperty({ required: false }) name?: string;
  @ApiProperty({ required: false }) tagline?: string;
  @ApiProperty({ required: false, type: String, nullable: true }) about?: string | null;
  @ApiProperty({ required: false, enum: City, enumName: 'City' }) city?: City;
  @ApiProperty({ required: false }) district?: string;
  @ApiProperty({ required: false }) address?: string;
  @ApiProperty({ required: false, type: String, nullable: true }) hours?: string | null;
  @ApiProperty({ required: false, enum: StoreSpeciality, enumName: 'StoreSpeciality', isArray: true }) specialities?: StoreSpeciality[];
  @ApiProperty({ required: false, enum: StoreActivityType, enumName: 'StoreActivityType' }) activityType?: StoreActivityType;
}

export const StoreChangeStatus = { PENDING: 'PENDING', APPROVED: 'APPROVED', REFUSED: 'REFUSED', CANCELLED: 'CANCELLED' } as const;
export type StoreChangeStatus = (typeof StoreChangeStatus)[keyof typeof StoreChangeStatus];

/** A change request as its seller sees it: what was asked, why, and what the team answered. */
export class StoreChangeRequestDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: Object.values(StoreChangeStatus), enumName: 'StoreChangeStatus' }) status: StoreChangeStatus;
  @ApiProperty({ type: ProposedChangesDto }) proposed: ProposedChangesDto;
  @ApiProperty() reason: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) reviewedAt: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'The admin’s reason for a refusal, plain text.' }) reviewNote: string | null;
}

export class StoreChangeRequestListDto {
  /** Newest first. */
  @ApiProperty({ type: [StoreChangeRequestDto] }) items: StoreChangeRequestDto[];
}

/** What a reader reads of a shop, as it is live. */
export class StoreProfileDto {
  @ApiProperty({ example: 'Page 237' }) name: string;
  @ApiProperty({ type: String, nullable: true }) tagline: string | null;
  @ApiProperty({ type: String, nullable: true }) about: string | null;
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty() district: string;
  @ApiProperty({ type: String, nullable: true }) address: string | null;
  @ApiProperty({ type: String, nullable: true }) hours: string | null;
  @ApiProperty({ enum: StoreSpeciality, enumName: 'StoreSpeciality', isArray: true }) specialities: StoreSpeciality[];
  @ApiProperty({ enum: StoreActivityType, enumName: 'StoreActivityType', nullable: true }) activityType: StoreActivityType | null;
}

/** `GET /v1/seller/store`: the seller's approved shop as it is live, and its latest change request. */
export class SellerStoreDto extends StoreProfileDto {
  @ApiProperty({ example: 'page-237', description: 'Never changes.' }) slug: string;
  @ApiProperty({
    enum: StoreStatus,
    enumName: 'StoreStatus',
    example: StoreStatus.APPROVED,
    description: 'Always APPROVED: a shop not approved is no storefront (404 NO_STORE, human decision of 02/12).',
  })
  status: StoreStatus;
  @ApiProperty({
    type: StoreChangeRequestDto,
    nullable: true,
    description: 'The latest request, whatever its status: pending, or refused with its reason until the next one.',
  })
  request: StoreChangeRequestDto | null;
}

export class ChangedStoreDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() slug: string;
  @ApiProperty({ description: 'Its live name.' }) name: string;
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty() district: string;
}

/** A row of the guichet: « Modification · <shop> », its wait, the fields it changes. */
export class QueuedStoreChangeDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ type: ChangedStoreDto }) store: ChangedStoreDto;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: string;
  @ApiProperty({ enum: STORE_CHANGE_FIELDS, enumName: 'StoreChangeField', isArray: true, description: 'In the storefront’s order.' })
  fields: StoreChangeField[];
  @ApiProperty({ description: 'A request on the admin’s own shop: another admin decides it.' }) ownedByYou: boolean;
}

export class StoreChangeQueueDto {
  /** Oldest first. */
  @ApiProperty({ type: [QueuedStoreChangeDto] }) items: QueuedStoreChangeDto[];
}

/** `GET /v1/admin/store-change-requests/{id}`: « ancien → nouveau », the reason, the shop's earlier requests. */
export class StoreChangeDetailDto extends StoreChangeRequestDto {
  @ApiProperty({ type: ChangedStoreDto }) store: ChangedStoreDto;
  @ApiProperty({ example: 'Brice Ndongo', description: 'The shop’s owner; empty once the account is deleted.' }) ownerName: string;
  @ApiProperty() ownedByYou: boolean;
  @ApiProperty({ type: StoreProfileDto, description: 'The live values, read now.' }) current: StoreProfileDto;
  @ApiProperty({ type: [StoreChangeRequestDto], description: 'The shop’s other requests, newest first.' }) history: StoreChangeRequestDto[];
}
