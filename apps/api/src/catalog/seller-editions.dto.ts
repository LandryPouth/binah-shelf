import { ApiProperty } from '@nestjs/swagger';
import { BookFormat } from '../generated/prisma/enums.js';

/** An edition a seller may list a copy of (story 04-02, « Quel livre ? »): the work's title and author, the edition's reference. */
export class SellerEditionDto {
  @ApiProperty({ format: 'uuid', description: 'The edition (`editionId` of `POST /v1/seller/listings`)' }) id: string;
  @ApiProperty({ example: 'Ville cruelle' }) title: string;
  @ApiProperty({ example: 'Eza Boto' }) author: string;
  @ApiProperty({ type: String, nullable: true, example: 'Présence Africaine' }) publisher: string | null;
  @ApiProperty({ enum: BookFormat, enumName: 'BookFormat', nullable: true }) format: BookFormat | null;
  @ApiProperty({ type: Number, nullable: true, example: 1971 }) publishedYear: number | null;
  @ApiProperty({ type: String, nullable: true, example: '9782708701231', description: 'ISBN-13, 13 digits' }) isbn: string | null;
}

export class SellerEditionsDto {
  @ApiProperty({ type: [SellerEditionDto], description: 'At most 10, the most relevant first; in stock anywhere or not' })
  items: SellerEditionDto[];
}
