import { ApiProperty } from '@nestjs/swagger';
import { City } from '../generated/prisma/enums.js';

/** What a reader sees of a shop beside one of its copies (a search result, a book page). */
export class StoreSummaryDto {
  @ApiProperty({ example: 'page-237' }) slug: string;
  @ApiProperty({ example: 'Page 237' }) name: string;
  @ApiProperty({ example: 'Bastos' }) district: string;
}

/** The shop of a copy on the book page: its city too (« Bastos, Yaoundé »). */
export class CopyStoreDto extends StoreSummaryDto {
  @ApiProperty({ enum: City, enumName: 'City' }) city: City;
}
