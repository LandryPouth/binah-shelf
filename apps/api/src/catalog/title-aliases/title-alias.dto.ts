import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, MaxLength } from 'class-validator';
import { PlainText } from '../../common/text-guard/plain-text.decorator.js';
import { REFERENCE_RULES, ReferenceText } from '../reference-text.js';

/**
 * The languages a seller may give another title in: the catalogue's (the form offers these), never
 * the book's own (400 `ALIAS_SAME_LANGUAGE`). An unknown code would show a bare code and dodge a removal.
 */
export const ALIAS_LANGUAGES = ['fr', 'en'] as const;

/**
 * « Ce livre existe aussi en anglais sous le titre… » (story 15-03): a title as published in
 * another language, typed by a seller. Plain text, 1–200 characters, no contact details (the
 * 14-02 guard), as a book's own title.
 */
export class OtherTitleDto {
  @ApiProperty({ maxLength: REFERENCE_RULES.titleMax, example: 'The Little Prince' })
  @ReferenceText(REFERENCE_RULES.titleMax)
  @PlainText({ max: REFERENCE_RULES.titleMax })
  title: string;

  @ApiProperty({ enum: ALIAS_LANGUAGES, example: 'en', description: 'ISO 639-1, one of the catalogue\'s languages, not the book\'s own (400 ALIAS_SAME_LANGUAGE)' })
  @IsString()
  @IsIn(ALIAS_LANGUAGES)
  language: string;
}

/** Where a suggested title comes from: a live title of the book, or a catalogue book by the same author. */
export const SUGGESTION_KINDS = ['ALIAS', 'CATALOGUE'] as const;

/** A title the form offers under the field, one tap to take (story 15-03). */
export class TitleSuggestionDto {
  @ApiProperty({ example: 'Houseboy' }) title: string;
  @ApiProperty({ example: 'en' }) language: string;
  @ApiProperty({ enum: SUGGESTION_KINDS, enumName: 'TitleSuggestionKind' }) kind: (typeof SUGGESTION_KINDS)[number];
}

export class TitleSuggestionsDto {
  @ApiProperty({ type: [TitleSuggestionDto], description: 'At most 10: the book\'s live titles in that language first, then catalogue books in that language by the same author' })
  items: TitleSuggestionDto[];
}

export class TitleSuggestionsQueryDto {
  @ApiProperty({ enum: ALIAS_LANGUAGES, example: 'en', description: 'The language of the other title, ISO 639-1' })
  @IsString()
  @IsIn(ALIAS_LANGUAGES)
  language: string;
}

/** A book's title in another language, as its page shows it (story 15-03). */
export class BookTitleAliasDto {
  @ApiProperty({ format: 'uuid', description: 'For the admin\'s « Retirer ce titre »' }) id: string;
  @ApiProperty({ example: 'Houseboy' }) title: string;
  @ApiProperty({ example: 'en' }) language: string;
  @ApiProperty({ type: String, nullable: true, example: 'houseboy', description: 'The linked catalogue book\'s page, while it has a copy on sale' })
  linkedSlug: string | null;
}


/** A book's address; longer than `SLUG_MAX`, since a slug taken twice gets a suffix. */
const ADDRESS_MAX = 200;

/** The book whose page the owner is on (story 15-16). */
export class TitleCandidatesQueryDto {
  @ApiProperty({ maxLength: ADDRESS_MAX, example: 'une-vie-de-boy' })
  @IsString()
  @MaxLength(ADDRESS_MAX)
  slug: string;
}

/** « Réunir avec un autre titre » (story 15-16): the book of the page, and the one picked in the list. */
export class JoinTitlesDto {
  @ApiProperty({ maxLength: ADDRESS_MAX, example: 'une-vie-de-boy' })
  @IsString()
  @MaxLength(ADDRESS_MAX)
  slug: string;

  @ApiProperty({ maxLength: ADDRESS_MAX, example: 'houseboy' })
  @IsString()
  @MaxLength(ADDRESS_MAX)
  otherSlug: string;
}

/** A book the owner can pick, by the same author in the other language (story 15-16). */
export class TitleCandidateDto {
  @ApiProperty({ example: 'houseboy' }) slug: string;
  @ApiProperty({ example: 'Houseboy' }) title: string;
  @ApiProperty({ example: 'Ferdinand Oyono' }) author: string;
  @ApiProperty({ type: String, nullable: true, example: null, description: 'The title already joined to it; it cannot be picked' })
  joinedWith: string | null;
}

export class TitleCandidatesDto {
  @ApiProperty({ example: 'Une vie de boy', description: 'The title of the book asked about' }) title: string;
  @ApiProperty({ type: String, nullable: true, example: 'fr', description: 'Its language, ISO 639-1; the list is in the other of fr and en' })
  language: string | null;
  @ApiProperty({ type: [TitleCandidateDto], description: 'Every one, by title; empty when the author names nobody or the language is neither fr nor en' })
  items: TitleCandidateDto[];
}
