import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BookFormat } from '../generated/prisma/enums.js';

/**
 * A copy's edition, as its label reads (« Présence Africaine · poche · 1971 », story 04-01): on
 * the book page when the work has more than one edition, and in an ISBN search for the copies
 * of the work's other editions. A value the edition lacks is null.
 */
export class EditionLabelDto {
  @ApiProperty({ type: String, nullable: true, example: 'Présence Africaine' }) publisher: string | null;
  @ApiProperty({ enum: BookFormat, enumName: 'BookFormat', nullable: true }) format: BookFormat | null;
  @ApiProperty({ type: Number, nullable: true, example: 1971 }) publishedYear: number | null;
  @ApiPropertyOptional({
    description: 'Only when another edition of the work has the same publisher, format and year: this one\'s ISBN-13, to tell them apart',
    example: '9782708701231',
  })
  isbn?: string;
}
