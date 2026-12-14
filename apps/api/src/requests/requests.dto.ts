import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { SLUG_MAX } from '../common/slug.js';
import { PlainText } from '../common/text-guard/plain-text.decorator.js';
import { CharLength } from '../common/validation/char-length.js';
import { BookCondition, BookRequestStatus, City, RequestCondition } from '../generated/prisma/enums.js';
import { REQUEST_CURSOR_MAX } from './request-cursor.js';
import {
  AUTHOR_MAX,
  BUDGET_MAX_XAF,
  BUDGET_MIN_XAF,
  DETAILS_MAX,
  HIDE_REASON_MAX,
  HIDE_REASON_MIN,
  PRICE_MAX_XAF,
  PRICE_MIN_XAF,
  REQUEST_PAGE_MAX,
  TITLE_MAX,
  TITLE_MIN,
  tidyOptional,
  tidyTitle,
} from './request-rules.js';

/** A control (NUL, escape) or format (zero-width, bidi override) character. */
const VISIBLE_TEXT = /^[^\p{Cc}\p{Cf}]*$/u;

/** « On cherche… » (story 11-01, full form 11-04); the reader comes from the session. */
export class CreateRequestDto {
  @ApiProperty({ minLength: TITLE_MIN, maxLength: TITLE_MAX, example: 'Le Monde s’effondre', description: 'Trimmed; no link, email, phone or HTML (story 14-02), years and tome numbers allowed' })
  @Transform(tidyTitle)
  @CharLength(TITLE_MIN, TITLE_MAX)
  @Matches(VISIBLE_TEXT, { message: '$property must not hold a hidden character' })
  @PlainText({ max: TITLE_MAX })
  title: string;

  @ApiProperty({ enum: City, enumName: 'City' })
  @IsEnum(City)
  city: City;

  @ApiPropertyOptional({ maxLength: AUTHOR_MAX, example: 'Mongo Beti', description: '« Auteur (si vous le connaissez) »: trimmed, blank is none; no link, email, phone or HTML' })
  @IsOptional()
  @Transform(tidyOptional)
  @IsString()
  @CharLength(1, AUTHOR_MAX)
  @Matches(VISIBLE_TEXT, { message: '$property must not hold a hidden character' })
  @PlainText({ max: AUTHOR_MAX })
  author?: string;

  @ApiPropertyOptional({ maxLength: DETAILS_MAX, example: 'Édition CLÉ, 1956', description: '« Édition, ISBN ou précision »: trimmed, blank is none; years and tome numbers allowed, no contact' })
  @IsOptional()
  @Transform(tidyOptional)
  @IsString()
  @CharLength(1, DETAILS_MAX)
  @Matches(VISIBLE_TEXT, { message: '$property must not hold a hidden character' })
  @PlainText({ max: DETAILS_MAX })
  details?: string;

  @ApiPropertyOptional({ enum: RequestCondition, enumName: 'RequestCondition', default: 'ANY', description: '« État accepté »: NEW_ONLY a new copy, USED a second-hand one, ANY either' })
  @IsOptional()
  @IsEnum(RequestCondition)
  acceptedCondition?: RequestCondition;

  @ApiPropertyOptional({ minimum: BUDGET_MIN_XAF, maximum: BUDGET_MAX_XAF, example: 4000, description: '« Budget max FCFA », whole francs; none: any price' })
  @IsOptional()
  @IsInt()
  @Min(BUDGET_MIN_XAF)
  @Max(BUDGET_MAX_XAF)
  budgetXaf?: number;

  @ApiPropertyOptional({ default: false, description: '« Programme scolaire »' })
  @IsOptional()
  @IsBoolean()
  school?: boolean;

  @ApiPropertyOptional({
    maxLength: SLUG_MAX,
    example: 'le-monde-s-effondre',
    description: 'The book picked among the suggestions (its `slug`, as `/v1/search/suggest` gives it): the request turns FOUND by itself when a shop of its city has it in stock',
  })
  @IsOptional()
  @IsString()
  @MaxLength(SLUG_MAX)
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, { message: '$property must be a book slug' })
  bookSlug?: string;

  @ApiPropertyOptional({ format: 'uuid', description: '« Une photo de la couverture ? »: the reader’s confirmed upload (`/v1/request-photos`), one per request' })
  @IsOptional()
  @IsUUID()
  photoId?: string;
}

/** `?tab=&city=&cursor=&limit=` of the public list (story 11-04). */
export class RequestListQueryDto {
  @ApiPropertyOptional({ enum: ['popular', 'recent', 'found'], default: 'popular' })
  @IsOptional()
  @IsIn(['popular', 'recent', 'found'])
  tab?: RequestTab;

  @ApiPropertyOptional({ enum: City, enumName: 'City', description: 'One city; none: every city' })
  @IsOptional()
  @IsEnum(City)
  city?: City;

  @ApiPropertyOptional({ maxLength: REQUEST_CURSOR_MAX, description: 'The `nextCursor` of the previous page' })
  @IsOptional()
  @IsString()
  @MaxLength(REQUEST_CURSOR_MAX * 2)
  cursor?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: REQUEST_PAGE_MAX, default: REQUEST_PAGE_MAX })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(REQUEST_PAGE_MAX)
  limit?: number;
}

export type RequestTab = 'popular' | 'recent' | 'found';

/** `POST /v1/admin/requests/{id}/hide`: why the owner hides it, for the journal. */
export class HideRequestDto {
  @ApiProperty({ minLength: HIDE_REASON_MIN, maxLength: HIDE_REASON_MAX, example: 'Annonce déguisée' })
  @Transform(tidyTitle)
  @IsString()
  @CharLength(HIDE_REASON_MIN, HIDE_REASON_MAX)
  @Matches(VISIBLE_TEXT, { message: '$property must not hold a hidden character' })
  reason: string;
}

/** « Trouvé chez Page 237 · Bon état · 5 500 F », or « Trouvé chez 2 boutiques · dès 3 000 F ». */
export class RequestFoundDto {
  @ApiProperty({ minimum: 1, description: 'How many shops of its city had it in stock, fitting, when it was found' }) shops: number;
  @ApiProperty({ description: 'The lowest fitting price then, in XAF' }) priceXaf: number;
  @ApiProperty({ type: String, nullable: true, description: 'The shop, when only one had it' }) shopName: string | null;
  @ApiProperty({ enum: BookCondition, enumName: 'BookCondition', nullable: true, description: 'Its copy’s condition, when only one shop had it' }) condition: BookCondition | null;
  @ApiProperty({ type: String, nullable: true, description: 'The book’s page, for « Voir l’offre »; null once the book is gone' }) bookSlug: string | null;
}

/** A request as anyone sees it (story 11-04): never the reader's id or name. */
export class PublicRequestDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty({ type: String, nullable: true }) author: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Shown as typed, never translated' }) details: string | null;
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ enum: BookRequestStatus, enumName: 'BookRequestStatus' }) status: BookRequestStatus;
  @ApiProperty({ enum: RequestCondition, enumName: 'RequestCondition' }) acceptedCondition: RequestCondition;
  @ApiProperty({ type: Number, nullable: true }) budgetXaf: number | null;
  @ApiProperty() school: boolean;
  @ApiProperty({ description: '« moi aussi » count' }) supportCount: number;
  @ApiProperty({ type: RequestFoundDto, nullable: true }) found: RequestFoundDto | null;
  @ApiProperty({ type: String, nullable: true, description: 'The cover photo the reader sent, if any; never who sent it' }) photoUrl: string | null;
}

export class RequestCountsDto {
  @ApiProperty({ description: '« Trouvés · N » of the city (or of every city)' }) found: number;
}

export class PublicRequestsDto {
  @ApiProperty({ type: [PublicRequestDto] }) items: PublicRequestDto[];
  @ApiProperty({ type: String, nullable: true, description: 'Pass it as `cursor` for the next page; null at the end' }) nextCursor: string | null;
  @ApiProperty({ type: RequestCountsDto }) counts: RequestCountsDto;
}

/** « moi aussi » after a tap: the count and the caller's own state. */
export class RequestSupportDto {
  @ApiProperty() supportCount: number;
  @ApiProperty() supportedByMe: boolean;
}

/** « Je l'ai » (story 11-01): the shop's price; the shop comes from the session. */
export class AnswerRequestDto {
  @ApiProperty({ minimum: PRICE_MIN_XAF, maximum: PRICE_MAX_XAF, example: 5500, description: 'Whole francs CFA' })
  @IsInt()
  @Min(PRICE_MIN_XAF)
  @Max(PRICE_MAX_XAF)
  priceXaf: number;
}

export class RequestAnswerDto {
  @ApiProperty({ example: 'Page 237' }) shopName: string;
  @ApiProperty({ example: 5500 }) priceXaf: number;
  @ApiProperty({ format: 'date-time' }) answeredAt: string;
}

/** One of the reader's own requests: what anyone sees, its end date, and the answers of approved shops, oldest first. */
export class MyRequestDto extends PublicRequestDto {
  @ApiProperty({ format: 'date-time' }) expiresAt: string;
  @ApiProperty({ type: [RequestAnswerDto] }) answers: RequestAnswerDto[];
}

export class MyRequestsDto {
  @ApiProperty({ type: [MyRequestDto], description: 'Newest first; hidden ones left out' }) items: MyRequestDto[];
  @ApiProperty({ type: [String], description: 'The reader’s own open requests (never « moi aussi » on them)' }) ownOpenIds: string[];
  @ApiProperty({ type: [PublicRequestDto], description: 'The requests the reader supports, open, found or closed; newest « moi aussi » first, 100 at most' })
  supported: PublicRequestDto[];
  @ApiProperty({ type: [String], description: 'The requests still open the reader said « moi aussi » to (« vous aussi »)' }) supportedIds: string[];
}

/** A request as a shop sees it: never the reader's name or id (the board's privacy line). */
export class SellerRequestDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ description: 'Whether the caller’s shop answered it already' }) answeredByMe: boolean;
  @ApiProperty({ type: Number, nullable: true, description: 'The price of the caller’s answer, in XAF; null before it answered' }) myPriceXaf: number | null;
}

export class SellerRequestsDto {
  @ApiProperty({ type: [SellerRequestDto], description: 'The open requests of the shop’s city, newest first, at most 100' }) items: SellerRequestDto[];
}
