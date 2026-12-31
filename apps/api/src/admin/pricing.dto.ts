import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsDivisibleBy, IsInt, IsString, IsUUID, Matches, Max, Min, ValidateIf } from 'class-validator';
import { CharLength } from '../common/validation/char-length.js';
import { JournalActorDto } from './journal.dto.js';

export const PRICING_REASON_MIN = 10;
export const PRICING_REASON_MAX = 300;

const tidy = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value);
/** No control or format character (an invisible character could hide in the journal). */
const PLAIN_TEXT = /^[^\p{Cc}\p{Cf}]*$/u;

/** A rate in basis points, from 0 to `max` in steps of `step` (the CHECKs of `PricingSetting`). */
function Rate(max: number, step: number, example: number): PropertyDecorator {
  return (target, property) => {
    for (const decorate of [ApiProperty({ type: 'integer', minimum: 0, maximum: max, multipleOf: step, example }), IsInt(), Min(0), Max(max), IsDivisibleBy(step)])
      decorate(target, property);
  };
}

/** What the rates give on 10 000 F of books without delivery. */
export class PricingExampleDto {
  @ApiProperty({ example: 10_000 }) booksXaf: number;
  @ApiProperty({ example: 11_300 }) readerPaysXaf: number;
  @ApiProperty({ example: 10_000 }) shopReceivesXaf: number;
  @ApiProperty({ example: 1000, description: 'Our commission' }) commissionXaf: number;
  @ApiProperty({ example: 300, description: 'The provider’s fee expected' }) providerFeeXaf: number;
}

/** One change of the rates. */
export class PricingHistoryLineDto {
  @ApiProperty() id: string;
  @ApiProperty() commissionRateBps: number;
  @ApiProperty() providerFeeBps: number;
  @ApiProperty() buyerShareBps: number;
  @ApiProperty() reason: string;
  @ApiProperty({ type: JournalActorDto }) actor: JournalActorDto;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: string;
}

/** `GET /v1/admin/settings/pricing` (story 08-12). */
export class PricingSettingsDto {
  @ApiProperty({ type: String, nullable: true, description: 'The current setting; null while the env values apply. Sent back as `basedOnId`' }) id: string | null;
  @ApiProperty({ type: String, enum: ['SETTING', 'DEFAULT'] }) source: 'SETTING' | 'DEFAULT';
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) changedAt: string | null;
  @ApiProperty({ description: 'Basis points (1 000 = 10 %)' }) commissionRateBps: number;
  @ApiProperty() providerFeeBps: number;
  @ApiProperty({ description: 'The reader’s part of the total fee (10 000 = all of it)' }) buyerShareBps: number;
  @ApiProperty({ type: PricingExampleDto }) example: PricingExampleDto;
  @ApiProperty({ type: [PricingHistoryLineDto], description: 'The last 20 changes, newest first' }) history: PricingHistoryLineDto[];
}

/** `PUT /v1/admin/settings/pricing`: the three rates, why, and the setting the form was read on. */
export class PutPricingDto {
  @Rate(3000, 50, 800) commissionRateBps: number;
  @Rate(1500, 10, 300) providerFeeBps: number;
  @Rate(10_000, 500, 5000) buyerShareBps: number;

  @ApiProperty({ minLength: PRICING_REASON_MIN, maxLength: PRICING_REASON_MAX, example: 'Tarif pilote.' })
  @Transform(tidy)
  @IsString()
  @CharLength(PRICING_REASON_MIN, PRICING_REASON_MAX)
  @Matches(PLAIN_TEXT)
  reason: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'The `id` the form read; null while the env values apply' })
  @ValidateIf((_: object, value: unknown) => value !== null)
  @IsUUID()
  basedOnId: string | null;
}
