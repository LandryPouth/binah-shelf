import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsInt, Matches, Max, Min } from 'class-validator';
import { PlainText } from '../common/text-guard/plain-text.decorator.js';
import { CharLength } from '../common/validation/char-length.js';
import { BookRequestStatus, City } from '../generated/prisma/enums.js';
import { PRICE_MAX_XAF, PRICE_MIN_XAF, TITLE_MAX, TITLE_MIN, tidyTitle } from './request-rules.js';

/** A control (NUL, escape) or format (zero-width, bidi override) character. */
const VISIBLE_TEXT = /^[^\p{Cc}\p{Cf}]*$/u;

/** « On cherche… » (story 11-01): a title and a city, nothing else (the reader comes from the session). */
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

/** One of the reader's own requests, with the answers of approved shops, oldest first. */
export class MyRequestDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ enum: BookRequestStatus, enumName: 'BookRequestStatus' }) status: BookRequestStatus;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) expiresAt: string;
  @ApiProperty({ type: [RequestAnswerDto] }) answers: RequestAnswerDto[];
}

export class MyRequestsDto {
  @ApiProperty({ type: [MyRequestDto], description: 'Newest first' }) items: MyRequestDto[];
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
