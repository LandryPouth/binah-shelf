import { ApiProperty } from '@nestjs/swagger';

const STATUSES = ['original', 'translated', 'cached', 'same-language', 'not-configured', 'disabled', 'failed', 'skipped'] as const;

/**
 * A shop's text as a reader sees it (story 12-04): `value` to show, `original` the shop's own
 * words (« Voir l'original »), their languages, and why `value` is what it is. Plain text: never HTML.
 */
export class LocalizedDto {
  @ApiProperty({ description: 'What to show: the translation when `status` is translated or cached, else the original' }) value: string;
  @ApiProperty({ description: "The shop's own words, unchanged" }) original: string;
  @ApiProperty({ type: String, nullable: true, example: 'fr', description: 'The language `original` is in (declared or detected); null: unknown' }) sourceLang: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'en', description: 'The language of `value` (its lang attribute); null: unknown' }) lang: string | null;
  @ApiProperty({ enum: STATUSES, enumName: 'TranslationStatus', description: 'translated / cached: show the label « Traduit automatiquement · Voir l’original »; anything else: the original, no label' })
  status: (typeof STATUSES)[number];
}
