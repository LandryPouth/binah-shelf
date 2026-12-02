import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsString, Length } from 'class-validator';
import { City, StoreStatus } from '../generated/prisma/enums.js';

/** Same bounds as `SHOP_RULES` of packages/shared (shop-rules.spec.ts checks they agree). */
export const SHOP_NAME_MAX = 80;
export const SHOP_DISTRICT_MAX = 80;
/**
 * Control (NUL, escape) and format (zero-width, bidi override) characters, refused in the name
 * and the district: `SHOP_TEXT_FORBIDDEN` of packages/shared, the same pattern.
 */
export const SHOP_TEXT_FORBIDDEN = /[\p{Cc}\p{Cf}]/u;

/** Trimmed, inner spaces collapsed: « Page   Neuve » is « Page Neuve ». */
const tidy = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;

/**
 * `POST /v1/shop-application`. Only these four fields: the owner is the session's user, the
 * status is PENDING and the slug comes from the name, so a body naming `ownerId`, `status`
 * or `slug` is refused by the pipe (unknown fields are refused, app.setup.ts).
 */
export class CreateShopApplicationDto {
  @ApiProperty({
    example: 'Page Neuve',
    minLength: 1,
    maxLength: SHOP_NAME_MAX,
  })
  @Transform(tidy)
  @IsString()
  @Length(1, SHOP_NAME_MAX)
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
  @Length(1, SHOP_DISTRICT_MAX)
  district: string;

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
 * exists, even one only pending (nothing of a shop is public before approval).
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
  @ApiProperty({ enum: StoreStatus, enumName: 'StoreStatus' })
  status: StoreStatus;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  submittedAt: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  reviewedAt: string | null;
}
