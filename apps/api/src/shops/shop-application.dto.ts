import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsString,
  Length,
  ValidateIf,
} from 'class-validator';
import {
  City,
  StoreActivityType,
  StoreSpeciality,
  StoreStatus,
} from '../generated/prisma/enums.js';
import { PlainText } from '../common/text-guard/plain-text.decorator.js';
import { CharLength } from '../common/validation/char-length.js';

/** Same bounds as `SHOP_RULES` of packages/shared (shop-rules.spec.ts checks they agree). */
export const SHOP_NAME_MAX = 80;
export const SHOP_DISTRICT_MAX = 80;
export const SHOP_TAGLINE_MAX = 120;
export const SHOP_ADDRESS_MAX = 300;
/**
 * Control (NUL, escape) and format (zero-width, bidi override) characters, refused in every
 * text of the application: `SHOP_TEXT_FORBIDDEN` of packages/shared, the same pattern.
 */
export const SHOP_TEXT_FORBIDDEN = /[\p{Cc}\p{Cf}]/u;
/** The texts of an application, checked for hidden characters in this order. */
export const SHOP_TEXT_FIELDS = [
  'name',
  'tagline',
  'district',
  'address',
] as const;

/** Trimmed, inner spaces collapsed: « Page   Neuve » is « Page Neuve ». */
const tidy = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;

/** A text that may be cleared: `null` clears it as an empty one does, then tidied. */
const tidyOrClear = ({ value }: { value: unknown }) =>
  value === null ? '' : tidy({ value });

/**
 * Optional, but never `null`: a field left out is kept, a `null` is validated (and refused) like
 * any wrong value. `@IsOptional` would let `null` through to the database (review 1).
 */
const Optional = () =>
  ValidateIf((_: object, value: unknown) => value !== undefined);

/** One of each: « Jeunesse, Jeunesse » is « Jeunesse » (story 03-03, edge cases). */
const unique = ({ value }: { value: unknown }) =>
  Array.isArray(value) ? [...new Set(value)] : value;

/** The profile fields a draft may lack (story 03-03): left out, kept; `null` or empty texts clear. */
class ShopProfileExtrasDto {
  @ApiProperty({
    required: false,
    example:
      'Librairie de quartier à Bastos : littérature africaine, jeunesse et nouveautés.',
    maxLength: SHOP_TAGLINE_MAX,
    description: '« En une phrase ». Empty or null clears it.',
  })
  @Optional()
  @Transform(tidyOrClear)
  @IsString()
  @CharLength(0, SHOP_TAGLINE_MAX)
  @PlainText({ max: SHOP_TAGLINE_MAX })
  tagline?: string;

  @ApiProperty({
    required: false,
    example: 'Rue 1.839, en face de la pharmacie, à l’étage',
    maxLength: SHOP_ADDRESS_MAX,
    description: '« Adresse et repère ». Empty or null clears it.',
  })
  @Optional()
  @Transform(tidyOrClear)
  @IsString()
  @CharLength(0, SHOP_ADDRESS_MAX)
  // Becomes the storefront's: no phone, link, email or HTML (owner, 12/12/2026).
  @PlainText({ max: SHOP_ADDRESS_MAX })
  address?: string;

  @ApiProperty({
    required: false,
    enum: StoreSpeciality,
    enumName: 'StoreSpeciality',
    isArray: true,
    description: '« Ce que vous vendez surtout »; duplicates are collapsed; never null (an empty list clears it).',
  })
  @Optional()
  @Transform(unique)
  @IsArray()
  @ArrayMaxSize(Object.keys(StoreSpeciality).length)
  @IsEnum(StoreSpeciality, { each: true })
  specialities?: StoreSpeciality[];

  @ApiProperty({
    required: false,
    enum: StoreActivityType,
    enumName: 'StoreActivityType',
    description: 'Never null: once chosen, it is changed, not cleared.',
  })
  @Optional()
  @IsEnum(StoreActivityType)
  activityType?: StoreActivityType;
}

/**
 * `POST /v1/shop-application`: the draft, created once step 2 holds a name, a city and a
 * district (story 03-03; the slug comes from the name). The rest of the profile may come later,
 * by `PATCH`. The owner is the session's user, the status DRAFT and the slug the server's, so a
 * body naming `ownerId`, `status` or `slug` is refused by the pipe (unknown fields are refused,
 * app.setup.ts).
 */
export class CreateShopApplicationDto extends ShopProfileExtrasDto {
  @ApiProperty({
    example: 'Page Neuve',
    minLength: 1,
    maxLength: SHOP_NAME_MAX,
  })
  @Transform(tidy)
  @IsString()
  @CharLength(1, SHOP_NAME_MAX)
  // Becomes the storefront's: no phone nor email; a domain-like name stays (owner, 12/12/2026).
  @PlainText({ max: SHOP_NAME_MAX, kinds: ['phone', 'email'] })
  name: string;

  @ApiProperty({ enum: City, enumName: 'City' })
  @IsEnum(City)
  city: City;

  @ApiProperty({
    example: 'Bastos',
    minLength: 1,
    maxLength: SHOP_DISTRICT_MAX,
  })
  @Transform(tidy)
  @IsString()
  @CharLength(1, SHOP_DISTRICT_MAX)
  // Shown on every book card, the shops list and the storefront: the full guard, as the delivery-zone
  // districts and the pickup address (review 14-02 round 3).
  @PlainText({ max: SHOP_DISTRICT_MAX })
  district: string;
}

/**
 * `PATCH /v1/shop-application`: any field of the draft, the others kept. Not `PartialType`:
 * its `@IsOptional` would let `null` reach `slugify` and the non-null columns (review 1).
 */
export class UpdateShopApplicationDto extends ShopProfileExtrasDto {
  @ApiProperty({
    required: false,
    example: 'Page Neuve',
    minLength: 1,
    maxLength: SHOP_NAME_MAX,
  })
  @Optional()
  @Transform(tidy)
  @IsString()
  @CharLength(1, SHOP_NAME_MAX)
  // Becomes the storefront's: no phone nor email; a domain-like name stays (owner, 12/12/2026).
  @PlainText({ max: SHOP_NAME_MAX, kinds: ['phone', 'email'] })
  name?: string;

  @ApiProperty({ required: false, enum: City, enumName: 'City' })
  @Optional()
  @IsEnum(City)
  city?: City;

  @ApiProperty({
    required: false,
    example: 'Bastos',
    minLength: 1,
    maxLength: SHOP_DISTRICT_MAX,
  })
  @Optional()
  @Transform(tidy)
  @IsString()
  @CharLength(1, SHOP_DISTRICT_MAX)
  // Shown on every book card, the shops list and the storefront: the full guard, as the delivery-zone
  // districts and the pickup address (review 14-02 round 3).
  @PlainText({ max: SHOP_DISTRICT_MAX })
  district?: string;
}

/** `POST /v1/shop-application/submit`: the shop's number, verified by WhatsApp code first. */
export class SubmitShopApplicationDto {
  @ApiProperty({
    example: '6 99 12 40 21',
    maxLength: 32,
    description:
      'The shop’s contact number (Cameroon), verified by a WhatsApp code first (POST /v1/phone-verifications). Never public.',
  })
  @IsString()
  @Length(1, 32)
  phone: string;
}

/**
 * The caller's own application, as its owner sees it. `slug` is null until the shop is
 * approved: a clash suffix (`page-neuve-2`) would tell the applicant that a shop of that slug
 * exists, even one only pending (nothing of a shop is public before approval). Its number is
 * never sent back.
 */
export class ShopApplicationDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({
    type: String,
    example: 'page-neuve',
    nullable: true,
    description: 'Null until the shop is approved.',
  })
  slug: string | null;
  @ApiProperty({ example: 'Page Neuve' }) name: string;
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ example: 'Bastos' }) district: string;
  @ApiProperty({ type: String, nullable: true }) tagline: string | null;
  @ApiProperty({ type: String, nullable: true }) address: string | null;
  @ApiProperty({
    enum: StoreSpeciality,
    enumName: 'StoreSpeciality',
    isArray: true,
  })
  specialities: StoreSpeciality[];
  @ApiProperty({
    enum: StoreActivityType,
    enumName: 'StoreActivityType',
    nullable: true,
  })
  activityType: StoreActivityType | null;
  @ApiProperty({ enum: StoreStatus, enumName: 'StoreStatus' })
  status: StoreStatus;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The admin’s reason for a refusal or a change request (story 03-04).',
  })
  reviewNote: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  submittedAt: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  reviewedAt: string | null;
  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'The last save: « Enregistré automatiquement · 14:32 ».',
  })
  updatedAt: string;
}
