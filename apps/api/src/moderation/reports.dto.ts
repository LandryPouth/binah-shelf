import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsString, Matches, ValidateIf } from 'class-validator';
import { CharLength } from '../common/validation/char-length.js';
import { BookCondition, ListingStatus } from '../generated/prisma/enums.js';
import {
  REPORT_NOTE_MAX,
  REPORT_REASONS,
  type ReportReason,
  tidyReportNote,
} from './report-rules.js';

/** No control or format character (zero-width, bidi override) but the line break: the note is read as plain text. */
const PLAIN_TEXT = /^(?:[^\p{Cc}\p{Cf}]|\n)*$/u;

/** `POST /v1/listings/{id}/reports`: why the reader reports the copy. The reader is the session's. */
export class PostListingReportDto {
  @ApiProperty({
    enum: REPORT_REASONS,
    enumName: 'ListingReportReason',
    example: 'OTHER_COPY_PHOTOS',
  })
  @IsIn(REPORT_REASONS)
  reason: ReportReason;

  @ApiPropertyOptional({
    maxLength: REPORT_NOTE_MAX,
    example: 'La couverture n’est pas celle de cette édition',
    description:
      'Plain text, trimmed; required (1 to 300 characters) for OTHER, optional otherwise',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? tidyReportNote(value) || undefined : value,
  )
  @ValidateIf(
    (dto: PostListingReportDto) =>
      dto.reason === 'OTHER' || dto.note !== undefined,
  )
  @IsString()
  @Matches(PLAIN_TEXT)
  @CharLength(1, REPORT_NOTE_MAX)
  note?: string;
}

/** The report saved, or the reader's open one on this copy (a second « Signaler » makes no new row). */
export class ListingReportSentDto {
  @ApiProperty({ format: 'uuid' })
  id: string;
}

export class ReportReasonCountDto {
  @ApiProperty({ enum: REPORT_REASONS, enumName: 'ListingReportReason' })
  reason: ReportReason;
  @ApiProperty({ example: 2 })
  count: number;
}

export class ReportNoteDto {
  @ApiProperty({ enum: REPORT_REASONS, enumName: 'ListingReportReason' })
  reason: ReportReason;
  @ApiProperty({
    description: 'As the reader typed it: plain text, never HTML',
  })
  note: string;
  @ApiProperty({
    nullable: true,
    type: String,
    example: 'Aïcha N.',
    description:
      'First name and initial; null when the account is deleted. Never shown to the seller',
  })
  reporter: string | null;
}

/** One « Signalement » row of the guichet: one copy and its open reports. */
export class ReportedCopyDto {
  @ApiProperty({ format: 'uuid' })
  listingId: string;
  @ApiProperty({
    enum: ListingStatus,
    enumName: 'ListingStatus',
    description:
      'Its status now: WITHDRAWN once its shop withdrew it (« retiré par la boutique »), REMOVED if the owner already did',
  })
  status: ListingStatus;
  @ApiProperty()
  title: string;
  @ApiProperty({ nullable: true, type: String })
  author: string | null;
  @ApiProperty()
  bookSlug: string;
  @ApiProperty()
  shopName: string;
  @ApiProperty()
  shopSlug: string;
  @ApiProperty({ enum: BookCondition, enumName: 'BookCondition' })
  condition: BookCondition;
  @ApiProperty({ example: 4300 })
  priceXaf: number;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Its main photo, else the edition’s cover its seller kept',
  })
  photoUrl: string | null;
  @ApiProperty({
    type: [String],
    description: 'Its photos in order, for the thumbnails',
  })
  photos: string[];
  @ApiProperty({ example: 3, description: 'Open reports on the copy' })
  count: number;
  @ApiProperty({
    type: [ReportReasonCountDto],
    description:
      'Each reason given, with how many readers gave it, the most given first',
  })
  reasons: ReportReasonCountDto[];
  @ApiProperty({
    type: [ReportNoteDto],
    description: 'The notes readers added, oldest first',
  })
  notes: ReportNoteDto[];
  @ApiProperty({ format: 'date-time', description: 'The first open report' })
  since: string;
  @ApiProperty({ format: 'date-time', description: 'The last open report' })
  lastAt: string;
}

export class ReportedCopyListDto {
  @ApiProperty({
    type: [ReportedCopyDto],
    description: 'One row per copy with open reports, the oldest first',
  })
  items: ReportedCopyDto[];
  @ApiProperty({
    description: 'How many copies have open reports, all of them (items stop at 200)',
  })
  total: number;
}

/** « Retirer » or « Ignorer » done: how many open reports it closed. */
export class ReportsClosedDto {
  @ApiProperty({ format: 'uuid' })
  listingId: string;
  @ApiProperty({
    enum: ['REMOVED', 'DISMISSED'],
    enumName: 'ListingReportOutcome',
  })
  outcome: 'REMOVED' | 'DISMISSED';
  @ApiProperty({ example: 3 })
  closed: number;
}
