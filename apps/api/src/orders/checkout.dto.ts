import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { Equals, IsEnum, IsInt, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { CartDto } from '../cart/public/index.js';
import { CharLength } from '../common/validation/char-length.js';
import { City, DeliveryDelay, HandoverMode } from '../generated/prisma/enums.js';

/*
 * The checkout (story 07-04): what `GET /v1/checkout` answers and what `POST /v1/orders` takes.
 * Every amount is the API's; the browser sends only what the reader chose, and the delivery fee, the
 * books total and the service fee it showed: a changed option (409 HANDOVER_CHANGED), cart (409
 * CART_CHANGED) or rate (409 SERVICE_FEE_CHANGED, story 08-03) is refused, never repriced (review round 1).
 */

export const ADDRESS_LABEL_MAX = 30;
export const RECIPIENT_NAME_MAX = 80;
export const ADDRESS_DISTRICT_MAX = 40;
export const ADDRESS_LINE_MAX = 120;
export const LANDMARK_MAX = 160;
/** Longer than any honest way of typing a Cameroon number; the service applies the rule itself. */
const PHONE_TYPED_MAX = 32;
/** Above any honest cart: the books total a body may carry. */
export const BOOKS_XAF_MAX = 100_000_000;
/** At most this many saved addresses per reader: a sixth replaces the least recently used. */
export const SAVED_ADDRESSES_MAX = 5;
/**
 * The cart the page showed (review round 2): its lines as `listingId:quantity:language` (story 15-15;
 * `-`: no language given), sorted, comma-separated; empty for an empty cart. A page opened before
 * 15-15 names no language (`listingId:quantity`).
 */
export const CART_KEY = /^([0-9a-f-]{36}:\d{1,4}(:([a-z]{2}|-))?(,[0-9a-f-]{36}:\d{1,4}(:([a-z]{2}|-))?)*)?$/;
const CART_KEY_MAX = 4300;

/**
 * `cartKey` of `lines`: what the page and the API compare (`checkout.ts` on the web writes it the
 * same way). A line given no `language` at all is written in the old form.
 */
export function cartKeyOf(lines: ReadonlyArray<{ listingId: string; quantity: number; language?: string | null }>): string {
  return lines
    .map((line) => `${line.listingId}:${line.quantity}${line.language === undefined ? '' : `:${line.language ?? '-'}`}`)
    .sort()
    .join(',');
}

/** One line of plain text: trimmed, inner spaces and line breaks collapsed. */
const tidy = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value);
/** An empty optional text is no text. */
const tidyOptional = ({ value }: { value: unknown }) => {
  const text = tidy({ value });
  return text === '' ? undefined : text;
};
/** No control or format character (zero-width, bidi override) once tidied. */
const PLAIN_TEXT = /^[^\p{Cc}\p{Cf}]*$/u;

/** Who receives a pickup order: a name and a phone, saved on the order only. */
export class RecipientInputDto {
  @ApiProperty({ example: 'Aïcha N.', minLength: 1, maxLength: RECIPIENT_NAME_MAX })
  @Transform(tidy)
  @IsString()
  @CharLength(1, RECIPIENT_NAME_MAX)
  @Matches(PLAIN_TEXT)
  name: string;

  @ApiProperty({ example: '6 90 12 34 56', maxLength: PHONE_TYPED_MAX, description: 'A Cameroon number, as typed: normalised to E.164 by the API (`+237`, then 9 digits starting with 6 or 2)' })
  @IsString()
  @MaxLength(PHONE_TYPED_MAX)
  phone: string;
}

/** A new delivery address, saved with the order that uses it. */
export class AddressInputDto extends RecipientInputDto {
  @ApiPropertyOptional({ example: 'Maison', minLength: 1, maxLength: ADDRESS_LABEL_MAX, description: '« Maison » when left out' })
  @Transform(tidyOptional)
  @IsOptional()
  @IsString()
  @CharLength(1, ADDRESS_LABEL_MAX)
  @Matches(PLAIN_TEXT)
  label?: string;

  @ApiProperty({ example: 'Bastos', minLength: 1, maxLength: ADDRESS_DISTRICT_MAX, description: 'One of the chosen zone’s districts, or any for « Reste de <ville> »' })
  @Transform(tidy)
  @IsString()
  @CharLength(1, ADDRESS_DISTRICT_MAX)
  @Matches(PLAIN_TEXT)
  district: string;

  @ApiProperty({ example: 'Rue 1.839, portail bleu', minLength: 1, maxLength: ADDRESS_LINE_MAX })
  @Transform(tidy)
  @IsString()
  @CharLength(1, ADDRESS_LINE_MAX)
  @Matches(PLAIN_TEXT)
  addressLine: string;

  @ApiPropertyOptional({ example: 'après la pharmacie', maxLength: LANDMARK_MAX, description: '« Repère pour trouver la maison »' })
  @Transform(tidyOptional)
  @IsOptional()
  @IsString()
  @CharLength(1, LANDMARK_MAX)
  @Matches(PLAIN_TEXT)
  landmark?: string;
}

/**
 * `POST /v1/orders` (stories 07-01, 07-04): the browser's key for this « Payer », and the handover
 * chosen. A delivery names a zone and an address (a saved one by id, or a new one); a pickup names a
 * slot and its recipient. The same key again answers the first order, whatever the choice sent.
 */
export class PlaceOrderDto {
  @ApiProperty({ format: 'uuid', description: 'The same key again answers the same order, never a second one' })
  @IsUUID()
  idempotencyKey: string;

  @ApiProperty({ enum: HandoverMode, enumName: 'HandoverMode', description: 'Two modes (story 07-08): the shop delivers itself, or the reader picks up' })
  @IsEnum(HandoverMode)
  mode: HandoverMode;

  @ApiProperty({ minimum: 0, maximum: 50_000, example: 1000, description: 'The fee the page showed for this choice: another fee now is 409 HANDOVER_CHANGED' })
  @IsInt()
  @Min(0)
  @Max(50_000)
  feeXaf: number;

  @ApiProperty({ minimum: 0, maximum: BOOKS_XAF_MAX, example: 13000, description: 'The books total the page showed (the cart’s `booksXaf`): another total now (a line or a price changed) is 409 CART_CHANGED, never charged' })
  @IsInt()
  @Min(0)
  @Max(BOOKS_XAF_MAX)
  booksXaf: number;

  @ApiProperty({ minimum: 0, maximum: BOOKS_XAF_MAX, example: 1690, description: 'The service fee the page showed (the cart’s `serviceFeeXaf`): another fee now is 409 SERVICE_FEE_CHANGED, never charged' })
  @IsInt()
  @Min(0)
  @Max(BOOKS_XAF_MAX)
  serviceFeeXaf: number;

  @ApiProperty({
    maxLength: CART_KEY_MAX,
    example: '00000000-0000-4000-8000-000000000001:1:fr,00000000-0000-4000-8000-000000000002:2:-',
    description:
      'The cart the page showed: its lines as `listingId:quantity:language` (the copy’s `language`, `-` when null), sorted, comma-separated. Another cart now (a line swapped, even at the same total, or a language corrected) is 409 CART_CHANGED. The form without the language (`listingId:quantity`), of a page opened before story 15-15, is still accepted',
  })
  @IsString()
  @MaxLength(CART_KEY_MAX)
  @Matches(CART_KEY)
  cartKey: string;

  @ApiProperty({ enum: [true], description: '« En payant, vous acceptez les conditions… »: must be true' })
  @Equals(true)
  acceptTerms: true;

  @ApiPropertyOptional({ format: 'uuid', description: 'Delivery: the zone, from `GET /v1/checkout`' })
  @IsOptional()
  @IsUUID()
  zoneId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Delivery: one of the reader’s saved addresses (or `address`)' })
  @IsOptional()
  @IsUUID()
  addressId?: string;

  @ApiPropertyOptional({ type: AddressInputDto, description: 'Delivery: a new address, saved with the order (or `addressId`)' })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AddressInputDto)
  address?: AddressInputDto;

  @ApiPropertyOptional({ example: '2026-12-12-am', pattern: '^\\d{4}-\\d{2}-\\d{2}-(am|pm)$', description: 'Pickup: a slot’s `key`, from `GET /v1/checkout`' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}-(am|pm)$/)
  pickupSlot?: string;

  @ApiPropertyOptional({ type: RecipientInputDto, description: 'Pickup: who comes, and their phone' })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => RecipientInputDto)
  recipient?: RecipientInputDto;
}

/** A delivery zone as the reader picks it: the districts that share one price. */
export class CheckoutZoneDto {
  @ApiProperty({ format: 'uuid', description: 'Changes whenever the seller saves the zones again' }) id: string;
  @ApiProperty({ example: 'Bastos, Nlongkak', description: '« Reste de Yaoundé » for the rest of a city' }) label: string;
  @ApiProperty({ type: [String], description: 'Empty for the rest of a city' }) districts: string[];
  @ApiProperty() restOfCity: boolean;
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ enum: DeliveryDelay, enumName: 'DeliveryDelay' }) delay: DeliveryDelay;
  @ApiProperty({ example: 1000 }) feeXaf: number;
}

/** A named district, its price and the zone that serves it (story 07-08). */
export class CheckoutDistrictPriceDto {
  @ApiProperty({ example: 'Nlongkak', description: 'In the seller’s words' }) district: string;
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ format: 'uuid', description: 'What `POST /v1/orders` sends as `zoneId` for this district' }) zoneId: string;
  @ApiProperty({ enum: DeliveryDelay, enumName: 'DeliveryDelay' }) delay: DeliveryDelay;
  @ApiProperty({ example: 1000 }) feeXaf: number;
}

/** Every other district of a city, and its zone (« Autre quartier de Yaoundé »). */
export class CheckoutRestPriceDto {
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ format: 'uuid' }) zoneId: string;
  @ApiProperty({ enum: DeliveryDelay, enumName: 'DeliveryDelay' }) delay: DeliveryDelay;
  @ApiProperty({ example: 2000 }) feeXaf: number;
}

/** The checkout's district grid (story 07-08): the fee shows the moment the reader picks a district. */
export class CheckoutGridDto {
  @ApiProperty({ type: [CheckoutDistrictPriceDto], description: 'Sorted by name (accents and case ignored)' }) districts: CheckoutDistrictPriceDto[];
  @ApiProperty({ type: [CheckoutRestPriceDto] }) rests: CheckoutRestPriceDto[];
}

/** A pickup half-day. */
export class CheckoutSlotDto {
  @ApiProperty({ example: '2026-12-12-am', description: 'What `POST /v1/orders` sends back as `pickupSlot`' }) key: string;
  @ApiProperty({ example: 'Samedi 12 déc. · 9 h – 12 h' }) label: string;
  @ApiProperty({ example: '2026-12-12' }) date: string;
  @ApiProperty({ minimum: 1, maximum: 7 }) weekday: number;
  @ApiProperty() today: boolean;
  @ApiProperty({ description: 'Minutes from midnight, Douala' }) from: number;
  @ApiProperty({ description: 'Minutes from midnight, Douala' }) to: number;
}

export class CheckoutPickupDto {
  @ApiProperty({ type: String, nullable: true, example: 'Rue 1.839, Bastos' }) address: string | null;
  @ApiProperty({ example: 'Bastos' }) district: string;
  @ApiProperty({ type: String, nullable: true, example: 'en face de la pharmacie' }) note: string | null;
  @ApiProperty({ type: [CheckoutSlotDto], description: 'The next 3 open half-days; none: the shop sets no hours, pickup is not offered' }) slots: CheckoutSlotDto[];
}

export class CheckoutPauseDto {
  @ApiProperty({ example: '2026-12-26', description: 'The last day of the pause' }) until: string;
  @ApiProperty({ type: String, nullable: true }) note: string | null;
}

/** How the cart's shop hands its books over, now. */
export class CheckoutOptionsDto {
  @ApiProperty({ type: [CheckoutZoneDto] }) zones: CheckoutZoneDto[];
  @ApiProperty({ type: CheckoutGridDto }) grid: CheckoutGridDto;
  @ApiProperty({ type: CheckoutPickupDto }) pickup: CheckoutPickupDto;
  @ApiProperty({ type: CheckoutPauseDto, nullable: true, description: 'Orders paused today: no « Payer »' }) paused: CheckoutPauseDto | null;
}

/** One of the reader's saved addresses. */
export class SavedAddressDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Maison' }) label: string;
  @ApiProperty({ example: 'Aïcha N.' }) recipientName: string;
  @ApiProperty({ example: '+237690123456' }) phone: string;
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ example: 'Bastos' }) district: string;
  @ApiProperty({ example: 'Rue 1.839, portail bleu' }) addressLine: string;
  @ApiProperty({ type: String, nullable: true }) landmark: string | null;
}

/** `GET /v1/checkout`: the cart, its shop's options and the reader's own saved addresses (last used first). */
export class CheckoutDto {
  @ApiProperty({ type: CartDto }) cart: CartDto;
  @ApiProperty({ type: CheckoutOptionsDto, nullable: true, description: 'Null: the cart is empty, or its shop is no longer approved' }) options: CheckoutOptionsDto | null;
  @ApiProperty({ type: [SavedAddressDto] }) addresses: SavedAddressDto[];
}
