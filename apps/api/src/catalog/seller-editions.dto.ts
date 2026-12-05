import { ApiProperty } from '@nestjs/swagger';
import { BookFormat, ReferenceStatus } from '../generated/prisma/enums.js';

/**
 * An edition a seller may list a copy of (story 04-02, « Quel livre ? »): the work's title and
 * author, the edition's reference. From story 04-04, an approved edition, or one the caller's
 * shop proposed and that still waits (`PENDING_REVIEW`, « En attente de vérification »).
 */
export class SellerEditionDto {
  @ApiProperty({ format: 'uuid', description: 'The edition (`editionId` of `POST /v1/seller/listings`)' }) id: string;
  @ApiProperty({ format: 'uuid', description: 'Its work (`workId` of `POST /v1/seller/editions`, « Une autre édition de ce livre »)' }) workId: string;
  @ApiProperty({ example: 'Ville cruelle' }) title: string;
  @ApiProperty({ example: 'Eza Boto' }) author: string;
  @ApiProperty({ type: String, nullable: true, example: 'Présence Africaine' }) publisher: string | null;
  @ApiProperty({ enum: BookFormat, enumName: 'BookFormat', nullable: true }) format: BookFormat | null;
  @ApiProperty({ type: Number, nullable: true, example: 1971 }) publishedYear: number | null;
  @ApiProperty({ type: String, nullable: true, example: '9782708701236', description: 'ISBN-13, 13 digits' }) isbn: string | null;
  @ApiProperty({
    enum: [ReferenceStatus.APPROVED, ReferenceStatus.PENDING_REVIEW],
    enumName: 'SellerEditionStatus',
    description: 'PENDING_REVIEW: proposed by the caller\'s shop, waiting for Binah Shelf; its copies wait too',
  })
  status: 'APPROVED' | 'PENDING_REVIEW';
}

export class SellerEditionsDto {
  @ApiProperty({ type: [SellerEditionDto], description: 'At most 10, the most relevant first; in stock anywhere or not' })
  items: SellerEditionDto[];
}
