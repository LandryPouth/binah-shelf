import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { CharLength } from '../common/validation/char-length.js';
import { BookCondition, ListingStatus } from '../generated/prisma/enums.js';
import {
  MODERATION_SEARCH_MAX,
  REMOVAL_REASON_MAX,
  REMOVAL_REASON_MIN,
} from '../listings/public/index.js';

const CURSOR_MAX = 400;

/** Trimmed, inner spaces and line breaks collapsed: the reason is one paragraph of plain text. */
const tidy = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;
/** No control or format character (zero-width, bidi override) once tidied. */
const PLAIN_TEXT = /^[^\p{Cc}\p{Cf}]*$/u;

/** `?q=&shop=&status=&cursor=` of the guichet's « Catalogue » (story 10-04). */
export class AdminListingsQueryDto {
  @ApiPropertyOptional({
    maxLength: MODERATION_SEARCH_MAX,
    description:
      'A part of the title, the author or the shop’s name, without case or accents; empty: the newest',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MODERATION_SEARCH_MAX)
  q?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'One shop’s copies only',
  })
  @IsOptional()
  @IsUUID()
  shop?: string;

  @ApiPropertyOptional({
    enum: ['online', 'removed'],
    default: 'online',
    description: 'online: published copies; removed: copies the owner removed',
  })
  @IsOptional()
  @IsIn(['online', 'removed'])
  status?: 'online' | 'removed';

  @ApiPropertyOptional({
    maxLength: CURSOR_MAX,
    description: 'The `nextCursor` of the previous page',
  })
  @IsOptional()
  @IsString()
  @MaxLength(CURSOR_MAX)
  cursor?: string;
}

/** Why and when the owner removed it (the journal's last `LISTING_REMOVED` line). */
export class AdminListingRemovalDto {
  @ApiProperty({ example: 'Photos d’un autre exemplaire.' }) reason: string;
  @ApiProperty({ type: String, format: 'date-time' }) removedAt: string;
}

/** One row: the copy's public facts (no seller contact), and why it was removed. */
export class AdminListingDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({
    enum: [ListingStatus.PUBLISHED, ListingStatus.REMOVED],
    enumName: 'ModeratedListingStatus',
  })
  status: 'PUBLISHED' | 'REMOVED';
  @ApiProperty({ example: 'Ville cruelle' }) title: string;
  @ApiProperty({ type: String, nullable: true, example: 'Mongo Beti' }) author:
    string | null;
  @ApiProperty({
    example: 'ville-cruelle',
    description: 'The book page’s slug (« Voir sur la fiche »)',
  })
  bookSlug: string;
  @ApiProperty({ example: 'Feuillets' }) shopName: string;
  @ApiProperty({ example: 'feuillets' }) shopSlug: string;
  @ApiProperty({ enum: BookCondition, enumName: 'BookCondition' })
  condition: BookCondition;
  @ApiProperty({ example: 4300 }) priceXaf: number;
  @ApiProperty({ type: String, nullable: true, description: 'Its main photo' })
  photoUrl: string | null;
  @ApiProperty({
    type: AdminListingRemovalDto,
    nullable: true,
    description: 'Null unless removed',
  })
  removal: AdminListingRemovalDto | null;
}

export class AdminListingListDto {
  @ApiProperty({ type: [AdminListingDto], description: 'Newest first' })
  items: AdminListingDto[];
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Pass it as `cursor` for the next page; null on the last',
  })
  nextCursor: string | null;
}

/** `POST …/remove` and `…/restore`: why, journaled; a removal's reason is shown to the copy's seller as typed. */
export class ListingModerationReasonDto {
  @ApiProperty({
    minLength: REMOVAL_REASON_MIN,
    maxLength: REMOVAL_REASON_MAX,
    example: 'Photos d’un autre exemplaire.',
  })
  @Transform(tidy)
  @IsString()
  @CharLength(REMOVAL_REASON_MIN, REMOVAL_REASON_MAX)
  @Matches(PLAIN_TEXT)
  reason: string;
}

/** The copy after the change (or as it already was: doing it again changes nothing). */
export class ModeratedListingDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({
    enum: ListingStatus,
    enumName: 'ListingStatus',
    description: 'REMOVED, or the status it went back to',
  })
  status: ListingStatus;
}
