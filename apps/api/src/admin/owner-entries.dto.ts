import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsISO8601, IsOptional, IsString, IsUUID, Matches, Max, Min, ValidateIf } from 'class-validator';
import { CharLength } from '../common/validation/char-length.js';
import { ENTRY_AMOUNT_MAX } from '../payments/public/index.js';
import { JournalActorDto } from './journal.dto.js';

export const ENTRY_REASON_MIN = 10;
export const ENTRY_REASON_MAX = 300;
/** The most days one fee covers, and « Attendu d’après vos taux » reads at once. */
export const EXPECTED_DAYS_MAX = 92;

const KINDS = ['FEE', 'WITHDRAWAL'] as const;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const tidy = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value);
/** No control, format or lone surrogate character (one could hide in the journal, or be kept as another). */
const PLAIN_TEXT = /^[^\p{Cc}\p{Cf}\p{Cs}]*$/u;

function compose(...decorators: PropertyDecorator[]): PropertyDecorator {
  return (target, property) => {
    for (const decorate of decorators) decorate(target, property);
  };
}
/** A calendar day of Douala, `YYYY-MM-DD`, one that exists. */
const Day = () => compose(Matches(DAY), IsISO8601({ strict: true }));
const Reason = () =>
  compose(ApiProperty({ minLength: ENTRY_REASON_MIN, maxLength: ENTRY_REASON_MAX, example: 'Relevé du tableau de bord.' }), Transform(tidy), IsString(), CharLength(ENTRY_REASON_MIN, ENTRY_REASON_MAX), Matches(PLAIN_TEXT));
/** An id the page chooses: the same request sent again is answered, never booked again. */
const ChosenId = () => compose(ApiProperty({ type: String, format: 'uuid', description: 'Chosen by the page before the first tap, sent again with a retry' }), IsUUID(), Transform(({ value }) => (typeof value === 'string' ? value.toLowerCase() : value)));
const Amount = () => compose(ApiProperty({ type: 'integer', minimum: 1, maximum: ENTRY_AMOUNT_MAX, example: 3000 }), IsInt(), Min(1), Max(ENTRY_AMOUNT_MAX));

/** `POST /v1/admin/money/entries` (story 08-16). */
export class CreateOwnerEntryDto {
  @ChosenId() id: string;

  @ApiProperty({ enum: KINDS })
  @IsIn(KINDS)
  kind: (typeof KINDS)[number];

  @Amount() amountXaf: number;

  /** A fee covers days, a withdrawal none: a withdrawal that names one is refused below. */
  @ApiPropertyOptional({ type: String, format: 'date', description: 'A fee only: its first day, in Douala' })
  @ValidateIf((body: CreateOwnerEntryDto) => body.kind === 'FEE' || body.periodFrom !== undefined)
  @Day()
  periodFrom?: string;

  @ApiPropertyOptional({ type: String, format: 'date', description: 'A fee only: its last day, yesterday at the latest, 92 days at most from the first' })
  @ValidateIf((body: CreateOwnerEntryDto) => body.kind === 'FEE' || body.periodTo !== undefined)
  @Day()
  periodTo?: string;

  @Reason() reason: string;

  @ApiPropertyOptional({ description: 'It is another operation, though the same amount was recorded within 24 h' })
  @IsOptional()
  @IsBoolean()
  confirmed?: boolean;
}

/** `POST /v1/admin/money/entries/{id}/undo`. */
export class UndoOwnerEntryDto {
  @ChosenId() id: string;
  @Reason() reason: string;
}

export class OwnerEntriesQueryDto {
  @ApiPropertyOptional({ description: 'The `nextCursor` of the page before' })
  @IsOptional()
  @IsString()
  after?: string;
}

/** `GET /v1/admin/money/expected-fee?from&to`. */
export class ExpectedFeeQueryDto {
  @ApiProperty({ type: String, format: 'date' }) @Day() from: string;
  @ApiProperty({ type: String, format: 'date' }) @Day() to: string;
}

/** `GET /v1/admin/money/entries/preview`: what the confirmation shows. */
export class OwnerEntryPreviewQueryDto {
  @ApiProperty({ enum: KINDS })
  @IsIn(KINDS)
  kind: (typeof KINDS)[number];

  @Type(() => Number)
  @Amount()
  amountXaf: number;

  @ApiPropertyOptional({ type: String, format: 'date' }) @IsOptional() @Day() from?: string;
  @ApiPropertyOptional({ type: String, format: 'date' }) @IsOptional() @Day() to?: string;
}

export class OwnerEntryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: KINDS }) kind: (typeof KINDS)[number];
  @ApiProperty() amountXaf: number;
  @ApiProperty({ type: String, format: 'date', nullable: true }) periodFrom: string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true }) periodTo: string | null;
  @ApiProperty() reason: string;
  @ApiProperty({ type: JournalActorDto }) actor: JournalActorDto;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'The row this one undoes' }) reversesId: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'When that row was written' }) reversesAt: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'When this row was undone' }) undoneAt: string | null;
}

/** `GET /v1/admin/money/entries`, and what a write answers. */
export class OwnerEntriesDto {
  @ApiProperty({ description: '« À vous », never below 0: what a withdrawal may take' }) yourShareXaf: number;
  @ApiProperty({ description: 'What is missing when the share would be below 0, else 0' }) shortXaf: number;
  @ApiProperty({ type: String, format: 'date', description: 'Yesterday in Douala: the last day a fee may cover' }) lastOverDay: string;
  @ApiProperty({ type: String, format: 'date', nullable: true, description: 'The first finished day no fee covers since the first money received: a fee can be recorded back to it' }) firstUncoveredDay: string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true, description: 'That same day when more than 7 finished days are left uncovered in all, to be warned of' }) feesNotRecordedSince: string | null;
  @ApiProperty({ type: [OwnerEntryDto], description: 'Newest first, 30 a page' }) items: OwnerEntryDto[];
  @ApiProperty({ type: String, nullable: true }) nextCursor: string | null;
}

export class ExpectedFeeDto {
  @ApiProperty({ description: 'Each order paid in the period: its books at the rate kept on it, half up, summed' }) expectedXaf: number;
  @ApiProperty({ description: 'The fees recorded whose days are all in the period, undone ones left out' }) recordedXaf: number;
  @ApiProperty({ description: 'Recorded less expected. A gap is normal and never alerts' }) gapXaf: number;
}

export class OwnerEntryRefusalDto {
  @ApiProperty({ enum: ['ABOVE_YOUR_SHARE', 'ABOVE_CASH'] }) code: 'ABOVE_YOUR_SHARE' | 'ABOVE_CASH';
  @ApiProperty({ description: 'The most that can be recorded' }) amountXaf: number;
}

export class OwnerEntryExpectedDto {
  @ApiProperty() expectedXaf: number;
  @ApiProperty({ description: 'The amount typed less expected' }) gapXaf: number;
}

export class OwnerEntryPreviewDto {
  @ApiProperty() yourShareXaf: number;
  @ApiProperty() yourShareAfterXaf: number;
  @ApiProperty({ type: OwnerEntryRefusalDto, nullable: true }) refusal: OwnerEntryRefusalDto | null;
  @ApiProperty({ type: OwnerEntryExpectedDto, nullable: true, description: 'A fee with its days only' }) expected: OwnerEntryExpectedDto | null;
}
