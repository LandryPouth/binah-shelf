import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsISO8601,
  IsObject,
  IsString,
  Matches,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PlainText } from '../common/text-guard/plain-text.decorator.js';
import { CharLength } from '../common/validation/char-length.js';
import { City, DeliveryCarrier, DeliveryDelay } from '../generated/prisma/enums.js';
import {
  CARRIER_NAME_MAX,
  DAY_MINUTES,
  DELIVERY_NOTE_MAX,
  DISTRICT_MAX,
  DISTRICTS_MAX,
  FEE_MAX_XAF,
  FEE_MIN_XAF,
  tidyDistrict,
  ZONES_MAX,
} from './delivery-rules.js';

/** One line of plain text: trimmed, inner spaces and line breaks collapsed. */
const tidy = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value);
const tidyEach = ({ value }: { value: unknown }) => (Array.isArray(value) ? value.map((d) => (typeof d === 'string' ? tidyDistrict(d) : d)) : value);
/** No control or format character (zero-width, bidi override) once tidied. */
const PLAIN_TEXT = /^[^\p{Cc}\p{Cf}]*$/u;
/** A calendar date, `YYYY-MM-DD`. */
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const Nullable = () => ValidateIf((_: object, value: unknown) => value !== null);

/** One delivery zone, as the seller writes it and reads it back (story 07-03). */
export class DeliveryZoneDto {
  @ApiProperty({
    type: [String],
    maxItems: DISTRICTS_MAX,
    example: ['Bastos', 'Nlongkak', 'Etoa-Meki'],
    description: `The districts, in the seller's words (1–${DISTRICTS_MAX}, each 1–${DISTRICT_MAX} characters, trimmed); empty when the zone is the rest of its city`,
  })
  @Transform(tidyEach)
  @IsArray()
  @ArrayMaxSize(DISTRICTS_MAX)
  @IsString({ each: true })
  @CharLength(1, DISTRICT_MAX, { each: true })
  @Matches(PLAIN_TEXT, { each: true })
  // Shown to readers on every book page: no phone, link, email or HTML (story 14-02, review round 2).
  @PlainText({ max: DISTRICT_MAX }, { each: true })
  districts: string[];

  @ApiProperty({ description: '« Reste de <ville> »: every district of the city no other zone names' })
  @IsBoolean()
  restOfCity: boolean;

  @ApiProperty({ enum: City, enumName: 'City' })
  @IsEnum(City)
  city: City;

  @ApiProperty({ enum: DeliveryCarrier, enumName: 'DeliveryCarrier', description: 'SELLER: « votre livreur »; PARTNER: « coursier partenaire »' })
  @IsEnum(DeliveryCarrier)
  carrier: DeliveryCarrier;

  @ApiProperty({ example: 'Serge', minLength: 1, maxLength: CARRIER_NAME_MAX, description: 'Who delivers: the deliverer or the partner, by name' })
  @Transform(tidy)
  @IsString()
  @CharLength(1, CARRIER_NAME_MAX)
  @Matches(PLAIN_TEXT)
  carrierName: string;

  @ApiProperty({ enum: DeliveryDelay, enumName: 'DeliveryDelay' })
  @IsEnum(DeliveryDelay)
  delay: DeliveryDelay;

  @ApiProperty({ minimum: FEE_MIN_XAF, maximum: FEE_MAX_XAF, example: 1000, description: 'Whole CFA francs, all of it to the shop' })
  @IsInt()
  @Min(FEE_MIN_XAF)
  @Max(FEE_MAX_XAF)
  feeXaf: number;
}

/** `PUT /v1/seller/delivery/zones`: the whole ordered list, replacing the shop's zones. */
export class PutDeliveryZonesDto {
  @ApiProperty({ type: [DeliveryZoneDto], maxItems: ZONES_MAX, description: `In the order readers see them; at most ${ZONES_MAX}; empty: pickup only` })
  @IsArray()
  @ArrayMaxSize(ZONES_MAX)
  @ValidateNested({ each: true })
  @Type(() => DeliveryZoneDto)
  zones: DeliveryZoneDto[];
}

/** One open day for pickup: minutes from midnight in Douala. */
export class PickupDayDto {
  @ApiProperty({ minimum: 1, maximum: 7, description: '1 = Monday … 7 = Sunday' })
  @IsInt()
  @Min(1)
  @Max(7)
  weekday: number;

  @ApiProperty({ minimum: 0, maximum: DAY_MINUTES - 1, example: 540 })
  @IsInt()
  @Min(0)
  @Max(DAY_MINUTES - 1)
  opensAt: number;

  @ApiProperty({ minimum: 1, maximum: DAY_MINUTES, example: 1140, description: 'After opensAt; never past midnight (1440 = midnight)' })
  @IsInt()
  @Min(1)
  @Max(DAY_MINUTES)
  closesAt: number;
}

/** `PUT /v1/seller/delivery/pickup`: the note and the weekly hours. */
export class PutPickupDto {
  @ApiProperty({ type: String, nullable: true, maxLength: DELIVERY_NOTE_MAX, example: 'en face de la pharmacie, à l’étage', description: 'Empty or null clears it' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') || null : value))
  @Nullable()
  @IsString()
  @CharLength(1, DELIVERY_NOTE_MAX)
  @Matches(PLAIN_TEXT)
  // Shown to readers (book page, checkout): no phone, link, email or HTML (story 14-02).
  @PlainText({ max: DELIVERY_NOTE_MAX })
  note: string | null;

  @ApiProperty({ type: [PickupDayDto], maxItems: 7, description: 'One per open day; a day left out is closed' })
  @IsArray()
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => PickupDayDto)
  hours: PickupDayDto[];
}

/** A pause of orders: both ends included, dates in Douala. */
export class OrdersPauseDto {
  @ApiProperty({ example: '2026-12-24', format: 'date' })
  @Matches(DATE)
  @IsISO8601({ strict: true })
  from: string;

  @ApiProperty({ example: '2026-12-26', format: 'date', description: `On or after from, not past, at most 60 days from today` })
  @Matches(DATE)
  @IsISO8601({ strict: true })
  until: string;

  @ApiProperty({ type: String, nullable: true, maxLength: DELIVERY_NOTE_MAX })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') || null : value))
  @Nullable()
  @IsString()
  @CharLength(1, DELIVERY_NOTE_MAX)
  @Matches(PLAIN_TEXT)
  // Shown to readers (book page, checkout): no phone, link, email or HTML (story 14-02).
  @PlainText({ max: DELIVERY_NOTE_MAX })
  note: string | null;
}

/** `PUT /v1/seller/delivery/pause`: the pause, or null to lift it. */
export class PutOrdersPauseDto {
  @ApiProperty({ type: OrdersPauseDto, nullable: true })
  @Nullable()
  @IsObject()
  @ValidateNested()
  @Type(() => OrdersPauseDto)
  pause: OrdersPauseDto | null;
}

/** `GET` and every `PUT /v1/seller/delivery*`: how the shop hands its books over. */
export class SellerDeliveryDto {
  @ApiProperty({ type: [DeliveryZoneDto], description: 'In order' }) zones: DeliveryZoneDto[];
  @ApiProperty({ type: String, nullable: true, description: 'Pickup is always at the shop’s address (story 03-02)' }) address: string | null;
  @ApiProperty({ example: 'Bastos' }) district: string;
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ type: String, nullable: true }) pickupNote: string | null;
  @ApiProperty({ type: [PickupDayDto], description: 'Open days, Monday first' }) hours: PickupDayDto[];
  @ApiProperty({ type: OrdersPauseDto, nullable: true, description: 'The pause saved, current or to come; null without one' }) pause: OrdersPauseDto | null;
}
