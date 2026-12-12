import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, IsObject, IsString, Matches, ValidateIf, ValidateNested } from 'class-validator';
import { PlainText } from '../common/text-guard/plain-text.decorator.js';
import { CharLength } from '../common/validation/char-length.js';
import { City, StoreActivityType, StoreSpeciality, StoreStatus } from '../generated/prisma/enums.js';
import { SHOP_ADDRESS_MAX, SHOP_DISTRICT_MAX, SHOP_NAME_MAX, SHOP_TAGLINE_MAX } from './shop-application.dto.js';
import { STORE_ABOUT_MAX, STORE_HOURS_MAX, tidyAbout } from './store-change.rules.js';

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
 * The new values of a storefront change (stories 03-07 and 04-11): any of the fields a reader
 * reads, each by the rules of the application (03-03). The slug, the owner, the status, the number
 * are no field here: an unknown field is refused (app.setup.ts). `about` and `hours` may be cleared
 * (empty or null); the other texts never are, nor the specialities emptied.
 */
export class StoreChangesDto {
  @ApiProperty({ required: false, example: 'Page 237', minLength: 1, maxLength: SHOP_NAME_MAX })
  @Optional()
  @Transform(tidy)
  @IsString()
  @CharLength(1, SHOP_NAME_MAX)
  @Matches(PLAIN_TEXT)
  // Live at once on a PATCH: no phone nor email; a domain-like name (« Librairie.cm ») stays (owner, 12/12/2026).
  @PlainText({ max: SHOP_NAME_MAX, kinds: ['phone', 'email'] })
  name?: string;

  @ApiProperty({ required: false, minLength: 1, maxLength: SHOP_TAGLINE_MAX })
  @Optional()
  @Transform(tidy)
  @IsString()
  @CharLength(1, SHOP_TAGLINE_MAX)
  @Matches(PLAIN_TEXT)
  @PlainText({ max: SHOP_TAGLINE_MAX })
  tagline?: string;

  @ApiProperty({ required: false, type: String, nullable: true, maxLength: STORE_ABOUT_MAX, description: '« À propos »: plain text, paragraphs kept. Empty or null clears it.' })
  @Optional()
  @Transform(aboutOrClear)
  @IsString()
  @CharLength(0, STORE_ABOUT_MAX)
  @Matches(ABOUT_TEXT)
  @PlainText({ max: STORE_ABOUT_MAX, multiline: true })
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
  // Shown on every book card, the shops list and the storefront: the full guard, as the delivery-zone
  // districts and the pickup address (review 14-02 round 3).
  @PlainText({ max: SHOP_DISTRICT_MAX })
  district?: string;

  @ApiProperty({ required: false, minLength: 1, maxLength: SHOP_ADDRESS_MAX })
  @Optional()
  @Transform(tidy)
  @IsString()
  @CharLength(1, SHOP_ADDRESS_MAX)
  @Matches(PLAIN_TEXT)
  // Shown to readers: no phone, link, email or HTML; house, lot and PO box numbers pass (owner, 12/12/2026).
  @PlainText({ max: SHOP_ADDRESS_MAX })
  address?: string;

  @ApiProperty({ required: false, type: String, nullable: true, maxLength: STORE_HOURS_MAX, example: 'Lun – sam · 9 h – 19 h · dimanche fermé', description: '« Horaires »: one line. Empty or null clears it.' })
  @Optional()
  @Transform(tidyOrClear)
  @IsString()
  @CharLength(0, STORE_HOURS_MAX)
  @Matches(PLAIN_TEXT)
  @PlainText({ max: STORE_HOURS_MAX })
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

/** `PATCH /v1/seller/store`: the new values, online at once (story 04-11). */
export class UpdateStorefrontDto {
  @ApiProperty({ type: StoreChangesDto })
  @IsObject()
  @ValidateNested()
  @Type(() => StoreChangesDto)
  changes: StoreChangesDto;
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

/** `GET` and `PATCH /v1/seller/store`: the seller's approved shop as it is live. */
export class SellerStoreDto extends StoreProfileDto {
  @ApiProperty({ example: 'page-237', description: 'Never changes.' }) slug: string;
  @ApiProperty({
    enum: StoreStatus,
    enumName: 'StoreStatus',
    example: StoreStatus.APPROVED,
    description: 'Always APPROVED: a shop not approved is no storefront (404 NO_STORE, human decision of 02/12).',
  })
  status: StoreStatus;
}
