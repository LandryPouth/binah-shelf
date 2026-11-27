import { ApiProperty } from '@nestjs/swagger';
import { BookCondition } from '../generated/prisma/enums.js';

export class StoreSummaryDto {
  @ApiProperty({ example: 'page-237' }) slug: string;
  @ApiProperty({ example: 'Page 237' }) name: string;
  @ApiProperty({ example: 'Bastos' }) district: string;
}

export class ListingDto {
  @ApiProperty({ type: StoreSummaryDto }) store: StoreSummaryDto;
  @ApiProperty({ description: 'Price in whole CFA francs (XAF)', example: 7500 }) priceXaf: number;
  @ApiProperty({ enum: BookCondition, enumName: 'BookCondition' }) condition: BookCondition;
  @ApiProperty({ example: 3 }) quantity: number;
}

/** What the book page needs: the shared book reference and the one listing it shows. */
export class BookPageDto {
  @ApiProperty({ example: 'les-impatientes' }) slug: string;
  @ApiProperty({ example: 'Les Impatientes' }) title: string;
  @ApiProperty({ example: 'Djaïli Amadou Amal' }) author: string;
  @ApiProperty({ type: String, nullable: true }) isbn: string | null;
  @ApiProperty({ type: ListingDto, nullable: true }) listing: ListingDto | null;
}
