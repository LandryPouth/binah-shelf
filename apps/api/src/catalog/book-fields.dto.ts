import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsString, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { PlainText } from '../common/text-guard/plain-text.decorator.js';
import { Rayon } from '../generated/prisma/enums.js';
import { given, LANGUAGE, REFERENCE_RULES, ReferenceText, tidy } from './reference-text.js';

/**
 * « Le livre » (story 04-07, decided by the owner on 05/12/2026): what a shop types of the book
 * it sells. Title and author required; the rest optional, within the bounds of 04-01's CHECKs
 * (`REFERENCE_RULES`). Left out, empty or `null` is « not given ». Text is stored and shown as
 * text (never HTML); control and format characters are refused. Title, author and publisher hold
 * no link, email, phone or HTML (story 14-02, owner, 12/12/2026): an edition is shared by every shop.
 */
export class BookFieldsDto {
  @ApiProperty({ maxLength: REFERENCE_RULES.titleMax, example: 'Ville cruelle' })
  @ReferenceText(REFERENCE_RULES.titleMax)
  @PlainText({ max: REFERENCE_RULES.titleMax })
  title: string;

  @ApiProperty({ maxLength: REFERENCE_RULES.authorMax, example: 'Eza Boto' })
  @ReferenceText(REFERENCE_RULES.authorMax)
  @PlainText({ max: REFERENCE_RULES.authorMax })
  author: string;

  @ApiProperty({ required: false, type: String, nullable: true, maxLength: REFERENCE_RULES.publisherMax, example: 'Présence Africaine' })
  @ValidateIf(given)
  @ReferenceText(REFERENCE_RULES.publisherMax)
  @PlainText({ max: REFERENCE_RULES.publisherMax })
  publisher?: string | null;

  @ApiProperty({ required: false, type: Number, nullable: true, minimum: REFERENCE_RULES.yearMin, maximum: REFERENCE_RULES.yearMax, example: 1954 })
  @ValidateIf(given)
  @IsInt()
  @Min(REFERENCE_RULES.yearMin)
  @Max(REFERENCE_RULES.yearMax)
  publishedYear?: number | null;

  @ApiProperty({
    required: false,
    type: String,
    nullable: true,
    example: '978-2-7087-0123-6',
    description: 'ISBN-10 or ISBN-13 with a valid check digit (else 400 ISBN_INVALID); stored as 13 digits. A known one picks its book (409 ISBN_OTHER_BOOK when the title or author differs)',
  })
  @ValidateIf(given)
  @IsString()
  @MaxLength(REFERENCE_RULES.isbnTypedMax)
  @Transform(tidy)
  isbn?: string | null;

  @ApiProperty({ required: false, type: String, nullable: true, example: 'fr', description: 'ISO 639-1, two lower-case letters' })
  @ValidateIf(given)
  @IsString()
  @Matches(LANGUAGE)
  language?: string | null;

  @ApiProperty({ required: false, enum: Rayon, enumName: 'Rayon', nullable: true, description: '« Genre »' })
  @ValidateIf(given)
  @IsEnum(Rayon)
  rayon?: Rayon | null;

  @ApiProperty({ required: false, type: Number, nullable: true, minimum: REFERENCE_RULES.pagesMin, maximum: REFERENCE_RULES.pagesMax })
  @ValidateIf(given)
  @IsInt()
  @Min(REFERENCE_RULES.pagesMin)
  @Max(REFERENCE_RULES.pagesMax)
  pages?: number | null;
}
