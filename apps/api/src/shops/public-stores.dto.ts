import { ApiProperty } from '@nestjs/swagger';
import { City } from '../generated/prisma/enums.js';

/** What a visitor sees of an approved shop (story 03-01; story 03-05 grows it). Never its owner or number. */
export class PublicStoreDto {
  @ApiProperty({ example: 'page-neuve' }) slug: string;
  @ApiProperty({ example: 'Page Neuve' }) name: string;
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
  @ApiProperty({ example: 'Bastos' }) district: string;
}
