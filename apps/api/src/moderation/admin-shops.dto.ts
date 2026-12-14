import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { CharLength } from '../common/validation/char-length.js';
import { City, StoreStatus } from '../generated/prisma/enums.js';
import {
  SHOP_LIST_PAGE,
  SHOP_LIST_PAGE_MAX,
  SUSPENSION_REASON_MAX,
  SUSPENSION_REASON_MIN,
} from '../shops/public/index.js';

/** The guichet's search: at most this many characters. */
export const SHOP_SEARCH_MAX = 80;
const CURSOR_MAX = 400;

/** Trimmed, inner spaces and line breaks collapsed: the reason is one paragraph of plain text. */
const tidy = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;
/** No control or format character (zero-width, bidi override) once tidied. */
const PLAIN_TEXT = /^[^\p{Cc}\p{Cf}]*$/u;

/** `?q=&status=&cursor=&limit=` of « Toutes les boutiques » (story 10-03). */
export class AdminShopsQueryDto {
  @ApiPropertyOptional({
    maxLength: SHOP_SEARCH_MAX,
    description: 'A part of the name or the district, without case or accents',
  })
  @IsOptional()
  @IsString()
  @MaxLength(SHOP_SEARCH_MAX)
  q?: string;

  @ApiPropertyOptional({
    enum: ['approved', 'suspended'],
    description: 'Both when absent',
  })
  @IsOptional()
  @IsIn(['approved', 'suspended'])
  status?: 'approved' | 'suspended';

  @ApiPropertyOptional({
    maxLength: CURSOR_MAX,
    description: 'The `nextCursor` of the previous page',
  })
  @IsOptional()
  @IsString()
  @MaxLength(CURSOR_MAX)
  cursor?: string;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: SHOP_LIST_PAGE_MAX,
    default: SHOP_LIST_PAGE,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(SHOP_LIST_PAGE_MAX)
  limit?: number;
}

/** One row: no phone, no email, the owner's first name and initial only. */
export class AdminShopDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Librairie Le Baobab' }) name: string;
  @ApiProperty({ example: 'librairie-le-baobab' }) slug: string;
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ example: 'Bastos' }) district: string;
  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Aïcha N.',
    description: 'Null without owner, or once the account is deleted',
  })
  owner: string | null;
  @ApiProperty({
    enum: [StoreStatus.APPROVED, StoreStatus.SUSPENDED],
    enumName: 'ModeratedShopStatus',
  })
  status: 'APPROVED' | 'SUSPENDED';
  @ApiProperty({ description: 'Its copies on sale (published)' })
  publishedCount: number;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  suspendedAt: string | null;
}

export class AdminShopListDto {
  @ApiProperty({ type: [AdminShopDto], description: 'By name' })
  items: AdminShopDto[];
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Pass it as `cursor` for the next page; null on the last',
  })
  nextCursor: string | null;
}

/** `POST …/suspend` and `…/reinstate`: why, journaled and shown to the seller as typed. */
export class ShopModerationReasonDto {
  @ApiProperty({
    minLength: SUSPENSION_REASON_MIN,
    maxLength: SUSPENSION_REASON_MAX,
    example: 'Vend des copies piratées.',
  })
  @Transform(tidy)
  @IsString()
  @CharLength(SUSPENSION_REASON_MIN, SUSPENSION_REASON_MAX)
  @Matches(PLAIN_TEXT)
  reason: string;
}

/** The shop after the change (or as it already was: doing it again changes nothing). */
export class ShopStandingDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({
    enum: [StoreStatus.APPROVED, StoreStatus.SUSPENDED],
    enumName: 'ModeratedShopStatus',
  })
  status: 'APPROVED' | 'SUSPENDED';
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  suspendedAt: string | null;
}
