import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { PlainText } from '../../common/text-guard/plain-text.decorator.js';
import { CharLength } from '../../common/validation/char-length.js';
import { RatingTag } from '../../generated/prisma/enums.js';
import { RATING_RULES, READER_RATING_TAGS, SHOP_RATING_TAGS, tidyRatingText } from './rating-rules.js';

/** No control or format character (zero-width, bidi override) but the line break: the text is read as plain text. */
const PLAIN_TEXT = /^(?:[^\p{Cc}\p{Cf}]|\n)*$/u;

const tidy = ({ value }: { value: unknown }) => (typeof value === 'string' ? tidyRatingText(value) : value);
/** An empty comment is none. */
const tidyOrNone = ({ value }: { value: unknown }) => {
  const text = tidy({ value });
  return text === '' || text === null ? undefined : text;
};

/** A public text of a rating: plain, tidied, 1 to 500 characters, no contact detail nor HTML (story 14-02's guard). */
function PublicText(transform: typeof tidy): PropertyDecorator {
  return (target, key) => {
    Transform(transform)(target, key);
    IsString()(target, key);
    Matches(PLAIN_TEXT)(target, key);
    CharLength(1, RATING_RULES.textMax)(target, key);
    PlainText({ max: RATING_RULES.textMax, multiline: true })(target, key);
  };
}

/** `POST /v1/orders/{ref}/rating`: the reader rates the shop. */
export class SendShopRatingDto {
  @ApiProperty({ minimum: RATING_RULES.starsMin, maximum: RATING_RULES.starsMax })
  @IsInt()
  @Min(RATING_RULES.starsMin)
  @Max(RATING_RULES.starsMax)
  stars: number;

  @ApiProperty({ enum: READER_RATING_TAGS, isArray: true, maxItems: READER_RATING_TAGS.length })
  @IsArray()
  @ArrayMaxSize(READER_RATING_TAGS.length)
  @ArrayUnique()
  @IsIn(READER_RATING_TAGS, { each: true })
  tags: (typeof READER_RATING_TAGS)[number][];

  @ApiPropertyOptional({ maxLength: RATING_RULES.textMax, description: 'Public once published; empty is none' })
  @IsOptional()
  @PublicText(tidyOrNone)
  comment?: string;
}

/** `POST /v1/seller/orders/{ref}/rating`: the shop rates the reader, by tags only. */
export class SendReaderRatingDto {
  @ApiProperty({ enum: SHOP_RATING_TAGS, isArray: true, minItems: 1, maxItems: SHOP_RATING_TAGS.length })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(SHOP_RATING_TAGS.length)
  @ArrayUnique()
  @IsIn(SHOP_RATING_TAGS, { each: true })
  tags: (typeof SHOP_RATING_TAGS)[number][];
}

/** `POST /v1/seller/ratings/{id}/reply`: the shop's one public answer. */
export class ReplyRatingDto {
  @ApiProperty({ minLength: 1, maxLength: RATING_RULES.textMax })
  @PublicText(tidy)
  text: string;
}

/** `POST /v1/admin/ratings/{id}/hide`: why, kept in the journal only. */
export class HideRatingDto {
  @ApiProperty({ minLength: RATING_RULES.hideReasonMin, maxLength: RATING_RULES.hideReasonMax })
  @Transform(tidy)
  @IsString()
  @CharLength(RATING_RULES.hideReasonMin, RATING_RULES.hideReasonMax)
  @Matches(PLAIN_TEXT)
  reason: string;
}

/** `?cursor=` of the two lists. */
export class RatingsPageQueryDto {
  @ApiPropertyOptional({ description: 'The previous page’s `next`' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  cursor?: string;
}

export class HiddenRatingDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() hiddenAt: Date;
}

export class MyRatingDto {
  @ApiProperty({ type: Number, nullable: true, description: 'Null for the shop’s rating of a reader' }) stars: number | null;
  @ApiProperty({ enum: RatingTag, enumName: 'RatingTag', isArray: true }) tags: RatingTag[];
  @ApiProperty({ type: String, nullable: true }) comment: string | null;
  @ApiProperty() sentAt: Date;
  @ApiProperty({ description: 'Public now: both sides rated, or the window is over' }) published: boolean;
  @ApiProperty({ description: 'When it becomes (or became) public' }) publishAt: Date;
  @ApiProperty({ description: 'Binah Shelf hid the comment; the stars stay' }) hidden: boolean;
  @ApiProperty({ type: String, nullable: true, description: 'The shop’s answer to the comment' }) reply: string | null;
}

/** One side's own rating of an order; nothing here says whether the other side has rated. */
export class OrderRatingDto {
  @ApiProperty({ description: 'The caller may send a rating now' }) open: boolean;
  @ApiProperty({ type: Date, nullable: true, description: 'The end of the window; null before the handover' }) until: Date | null;
  @ApiProperty({ type: String, nullable: true, example: 'Aïcha N.', description: 'The reader’s side: the name a public rating is signed with, null when their name cannot be published (« Un lecteur »); null for the shop' })
  signature: string | null;
  @ApiProperty({ type: MyRatingDto, nullable: true }) mine: MyRatingDto | null;
}

export class RatingTagCountDto {
  @ApiProperty({ enum: RatingTag, enumName: 'RatingTag' }) tag: RatingTag;
  @ApiProperty() count: number;
}

export class ReceivedTagsDto {
  @ApiProperty({ type: [RatingTagCountDto], nullable: true, description: 'Null under 3 shops' }) tags: RatingTagCountDto[] | null;
}

export class RatingSummaryDto {
  @ApiProperty({ example: 4.4, description: '(Σ stars + 4 × 5) / (readers + 5), one decimal' }) mean: number;
  @ApiProperty({ example: 3 }) raters: number;
}

export class PublicRatingDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ type: String, nullable: true, example: 'Aïcha N.', description: 'Null when deleted, or when the name cannot be published' }) author: string | null;
  @ApiProperty() authorDeleted: boolean;
  @ApiProperty({ type: Number, nullable: true, description: 'Null under 3 readers' }) stars: number | null;
  @ApiProperty() comment: string;
  @ApiProperty({ format: 'date', example: '2027-01-09', description: 'The day of publication in Douala' }) at: string;
  @ApiProperty({ type: String, nullable: true }) reply: string | null;
  @ApiProperty({ description: 'A dispute refunded the whole order' }) refundGranted: boolean;
}

export class StoreRatingsDto {
  @ApiProperty({ type: RatingSummaryDto, nullable: true, description: 'Null under 3 readers' }) summary: RatingSummaryDto | null;
  @ApiProperty({ type: [RatingTagCountDto], description: 'Empty under 3 readers' }) tags: RatingTagCountDto[];
  @ApiProperty({ type: [PublicRatingDto], description: 'Published comments, newest first, 10 a page' }) items: PublicRatingDto[];
  @ApiProperty({ type: String, nullable: true, description: 'Pass it as `cursor`; null on the last page' }) next: string | null;
}

export class SellerRatingDto extends PublicRatingDto {
  @ApiProperty({ example: 'BNH-0712-0001' }) orderRef: string;
}

export class SellerRatingsDto {
  @ApiProperty({ type: RatingSummaryDto, nullable: true }) summary: RatingSummaryDto | null;
  @ApiProperty({ type: [RatingTagCountDto] }) tags: RatingTagCountDto[];
  @ApiProperty({ type: [SellerRatingDto] }) items: SellerRatingDto[];
  @ApiProperty({ type: String, nullable: true }) next: string | null;
}
