import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BookCondition, BookFormat, Rayon } from '../generated/prisma/enums.js';
import { OTHER_COPIES_MAX } from './book-page.js';
import { SearchItemDto } from './search.dto.js';
import { CopyStoreDto } from './store-summary.dto.js';

/** The rail « Du même rayon »: at most this many copies. */
export const SAME_RAYON_MAX = 8;

/**
 * A copy's edition, as its label reads (« Présence Africaine · poche · 1971 », story 04-01). Sent
 * only when the work has more than one edition; a value the edition lacks is null.
 */
export class EditionLabelDto {
  @ApiProperty({ type: String, nullable: true, example: 'Présence Africaine' }) publisher: string | null;
  @ApiProperty({ enum: BookFormat, enumName: 'BookFormat', nullable: true }) format: BookFormat | null;
  @ApiProperty({ type: Number, nullable: true, example: 1971 }) publishedYear: number | null;
}

const EDITION_LABEL = {
  type: EditionLabelDto,
  description: "Only when the work has more than one edition: this copy's edition, to label it",
};

/** The one copy the page shows: one shop's copy (rule P5). */
export class ListingDto {
  @ApiProperty({ format: 'uuid', description: 'The copy shown; the page\'s address names it (`?listing=`)' }) id: string;
  @ApiProperty({ type: CopyStoreDto }) store: CopyStoreDto;
  @ApiProperty({ description: 'Price in whole CFA francs (XAF)', example: 7500 }) priceXaf: number;
  @ApiProperty({ enum: BookCondition, enumName: 'BookCondition' }) condition: BookCondition;
  @ApiProperty({ example: 3, description: '0: sold out at this shop' }) quantity: number;
  @ApiProperty({
    type: String,
    nullable: true,
    description: "The seller's photo of this copy, under the rules of `SearchItemDto.photoUrl`; null: the web draws a cover",
  })
  photoUrl: string | null;
  @ApiPropertyOptional(EDITION_LABEL) edition?: EditionLabelDto;
}

/** Another shop's copy in stock, listed only under a sold-out copy (rule P5). */
export class OtherCopyDto {
  @ApiProperty({ format: 'uuid', description: '`/books/{slug}?listing={listingId}` opens this copy' }) listingId: string;
  @ApiProperty({ type: CopyStoreDto }) store: CopyStoreDto;
  @ApiProperty({ enum: BookCondition, enumName: 'BookCondition' }) condition: BookCondition;
  @ApiProperty({ description: 'Price in whole CFA francs (XAF)', example: 4500 }) priceXaf: number;
  @ApiPropertyOptional(EDITION_LABEL) edition?: EditionLabelDto;
}

/** The shop's copy in stock, offered when the copy shown is sold out there (rule P5: the same shop, never another). */
export class SameShopCopyDto {
  @ApiProperty({ format: 'uuid', description: '`/books/{slug}?listing={listingId}` opens this copy' }) listingId: string;
  @ApiProperty({ enum: BookCondition, enumName: 'BookCondition' }) condition: BookCondition;
  @ApiProperty({ description: 'Price in whole CFA francs (XAF)', example: 7500 }) priceXaf: number;
  @ApiPropertyOptional(EDITION_LABEL) edition?: EditionLabelDto;
}

/**
 * What the book page may show: the work, the reference of the copy's edition (`isbn`,
 * `publisher`, `publishedYear`, `format`, `pages`; with no copy, the work's only edition, or
 * all null when it has several), the one copy it shows, and only what rule P5 lets it say of
 * other shops, counted per shop (its copies of the work, every edition, added up). With
 * 2 or more in stock at the shop, neither `otherShopsCount` nor `otherCopies` is in the response.
 */
export class BookPageDto {
  @ApiProperty({ example: 'les-impatientes' }) slug: string;
  @ApiProperty({ example: 'Les Impatientes' }) title: string;
  @ApiProperty({ example: 'Djaïli Amadou Amal' }) author: string;
  @ApiProperty({ type: String, nullable: true, description: "The copy's edition's ISBN-13, 13 digits", example: '9782708701231' }) isbn: string | null;
  @ApiProperty({ enum: Rayon, enumName: 'Rayon' }) rayon: Rayon;
  @ApiProperty({ description: 'ISO 639-1', example: 'fr' }) language: string;
  @ApiProperty({ type: String, nullable: true, example: 'Emmanuelle Collas' }) publisher: string | null;
  @ApiProperty({ type: Number, nullable: true, example: 2020 }) publishedYear: number | null;
  @ApiProperty({ enum: BookFormat, enumName: 'BookFormat', nullable: true }) format: BookFormat | null;
  @ApiProperty({ type: Number, nullable: true, example: 240 }) pages: number | null;
  @ApiProperty({ type: String, nullable: true }) summary: string | null;
  @ApiProperty({ type: ListingDto, nullable: true, description: 'null: no approved shop has ever listed the book (copies of a shop not approved are never shown, story 03-01)' })
  listing: ListingDto | null;
  @ApiProperty({ description: 'The copy shown is the last copy of the book at its shop (the shop\'s copies add up to 1)' }) lastCopy: boolean;
  @ApiPropertyOptional({ description: 'Only when `lastCopy`: how many OTHER shops have the book in stock', example: 2 })
  otherShopsCount?: number;
  @ApiPropertyOptional({
    type: [OtherCopyDto],
    maxItems: OTHER_COPIES_MAX,
    description: `Only when the shop has none left: other shops' copies in stock, cheapest first, at most ${OTHER_COPIES_MAX}`,
  })
  otherCopies?: OtherCopyDto[];
  @ApiPropertyOptional({
    type: SameShopCopyDto,
    description: "Only when the copy shown is sold out and its shop has another copy of the book in stock: that one (its cheapest)",
  })
  sameShopCopy?: SameShopCopyDto;
  @ApiProperty({
    type: [SearchItemDto],
    maxItems: SAME_RAYON_MAX,
    description: `Copies in stock of other books of the same rayon, one per book (its cheapest), each naming its shop; at most ${SAME_RAYON_MAX}`,
  })
  sameRayon: SearchItemDto[];
}
