import { ApiProperty } from '@nestjs/swagger';
import { BookFormat, Rayon } from '../generated/prisma/enums.js';

/**
 * A book Binah already knows, as « Le livre » suggests it (story 04-07; 04-02's search): the
 * work's title, author, language and rayon, the edition's reference; one tap fills the form with
 * them. Any shop's (story 04-08: no review of book sheets).
 */
export class SellerEditionDto {
  @ApiProperty({ format: 'uuid', description: 'The edition (`fromEditionId` of `POST /v1/seller/listings` once tapped)' }) id: string;
  @ApiProperty({ format: 'uuid', description: 'Its work' }) workId: string;
  @ApiProperty({ example: 'Ville cruelle' }) title: string;
  @ApiProperty({ example: 'Eza Boto' }) author: string;
  @ApiProperty({ type: String, nullable: true, example: 'Présence Africaine' }) publisher: string | null;
  @ApiProperty({ enum: BookFormat, enumName: 'BookFormat', nullable: true }) format: BookFormat | null;
  @ApiProperty({ type: Number, nullable: true, example: 1971 }) publishedYear: number | null;
  @ApiProperty({ type: String, nullable: true, example: '9782708701236', description: 'ISBN-13, 13 digits' }) isbn: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'fr', description: 'The work\'s language, ISO 639-1 (story 04-07: a tap fills it)' }) language: string | null;
  @ApiProperty({ enum: Rayon, enumName: 'Rayon', nullable: true, description: 'The work\'s rayon, « Genre »' }) rayon: Rayon | null;
  @ApiProperty({ type: Number, nullable: true, example: 220 }) pages: number | null;
}

export class SellerEditionsDto {
  @ApiProperty({ type: [SellerEditionDto], description: 'At most 10, the most relevant first; in stock anywhere or not' })
  items: SellerEditionDto[];
}
