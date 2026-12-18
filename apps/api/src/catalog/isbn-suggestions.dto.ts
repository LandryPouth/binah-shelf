import { ApiProperty } from '@nestjs/swagger';

/**
 * A catalogue edition the studio's ISBN field offers while the seller types (story 15-09). Its
 * facts and whether the caller's own shop has or had a copy of it: never a shop, a price, a copy
 * count or anything about another shop.
 */
export class IsbnSuggestionDto {
  @ApiProperty({ format: 'uuid', description: 'The edition' }) editionId: string;
  @ApiProperty({ example: '9782708701236', description: 'ISBN-13, 13 digits' }) isbn: string;
  @ApiProperty({ example: 'Ville cruelle', description: 'The work\'s title as published (never translated)' }) title: string;
  @ApiProperty({ example: 'Eza Boto' }) author: string;
  @ApiProperty({ type: String, nullable: true, example: 'Présence Africaine' }) publisher: string | null;
  @ApiProperty({ type: Number, nullable: true, example: 1971 }) publishedYear: number | null;
  @ApiProperty({ type: String, nullable: true, description: 'The edition\'s cover kept at Cloudinary (FOUND), else null' }) coverUrl: string | null;
  @ApiProperty({ description: '« Déjà dans votre boutique »: the caller\'s shop has or had a copy of it (any status, sold included)' }) ownShop: boolean;
}

export class IsbnSuggestionsDto {
  @ApiProperty({ type: [IsbnSuggestionDto], description: 'At most 3: the exact ISBN, then the shop\'s own, then the most copies on Binah, then the newest' })
  suggestions: IsbnSuggestionDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    example: '9782708701231',
    description: 'Set when the typed digits were a complete ISBN with a wrong check digit: the suggestions are the catalogue ISBNs one typo away (« Vouliez-vous dire… »)',
  })
  typoOf: string | null;
}
