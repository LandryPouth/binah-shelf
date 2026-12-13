import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsString, Matches } from 'class-validator';
import { CharLength } from '../common/validation/char-length.js';

export const SWITCH_REASON_MIN = 10;
export const SWITCH_REASON_MAX = 500;

const tidy = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value);
/** No control or format character (an invisible character could hide in the journal). */
const PLAIN_TEXT = /^[^\p{Cc}\p{Cf}]*$/u;

/** A shop's billed characters today. */
export class TranslationAuthorDto {
  @ApiProperty({ example: 'Librairie du Centre' }) shopName: string;
  @ApiProperty({ example: 4200 }) billedCharacters: number;
}

/** The circuit of the instance that answered (story 12-05). */
export class TranslationCircuitDto {
  @ApiProperty() open: boolean;
  @ApiProperty({ enum: ['quota', 'failures'], nullable: true, type: String, description: 'Why it is open; null when closed' }) reason: 'quota' | 'failures' | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'When calls resume; null when closed' }) until: string | null;
}

/** `GET /v1/admin/translation` (story 12-05, R8). */
export class TranslationOverviewDto {
  @ApiProperty({ description: 'A provider is configured (a DeepL key in production)' }) configured: boolean;
  @ApiProperty({ description: "The owner's switch" }) enabled: boolean;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) changedAt: string | null;
  @ApiProperty({ description: 'Billed characters since the 1st of the month (UTC)' }) monthBilledCharacters: number;
  @ApiProperty({ example: 500000 }) monthlyBudget: number;
  @ApiProperty() todayBilledCharacters: number;
  @ApiProperty({ example: 200000 }) dailyBudget: number;
  @ApiProperty({ example: 20000 }) shopDailyBudget: number;
  @ApiProperty({ type: [TranslationAuthorDto], description: "Today's five most costly shops, most first" }) topShopsToday: TranslationAuthorDto[];
  @ApiProperty({ type: TranslationCircuitDto }) circuit: TranslationCircuitDto;
}

/** `PUT /v1/admin/translation`: on or off, and why (journaled). */
export class PutTranslationSwitchDto {
  @ApiProperty() @IsBoolean() enabled: boolean;

  @ApiProperty({ minLength: SWITCH_REASON_MIN, maxLength: SWITCH_REASON_MAX, example: 'Lancement de la version anglaise.' })
  @Transform(tidy)
  @IsString()
  @CharLength(SWITCH_REASON_MIN, SWITCH_REASON_MAX)
  @Matches(PLAIN_TEXT)
  reason: string;
}
