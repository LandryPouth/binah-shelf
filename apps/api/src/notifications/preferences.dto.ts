import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsISO8601, IsOptional } from 'class-validator';
import { NotificationPreferenceKind } from '../generated/prisma/enums.js';

/** No field: the reader comes from the session; any field sent is refused (`VALIDATION_FAILED`). */
export class NoNotificationFieldsDto {}

/**
 * The yes, for the number the page showed: `verifiedAt` is that number's (GET `phone.verifiedAt`).
 * Another number verified since (another tab) is a 409 `PHONE_CHANGED`, never a yes for a number
 * the reader did not see. The reader still comes from the session; any other field is refused.
 */
export class GiveNotificationConsentDto {
  @ApiPropertyOptional({ format: 'date-time', description: 'The shown number’s verifiedAt; the page always sends it' })
  @IsOptional()
  @IsISO8601({ strict: true })
  verifiedAt?: string;
}

/** One switch of « Ce qu'on vous envoie ». */
export class NotificationKindDto {
  @ApiProperty({ enum: NotificationPreferenceKind, enumName: 'NotificationPreferenceKind' }) kind: NotificationPreferenceKind;
  @ApiProperty({ description: 'No switch saved yet reads as off' }) enabled: boolean;
}

/** The number the reader said yes for. */
export class NotificationConsentDto {
  @ApiProperty({ example: '+237 6•• •• •• 21' }) phoneMasked: string;
  @ApiProperty({ format: 'date-time' }) consentedAt: string;
  @ApiProperty({ description: 'false when the reader verified another number since: nothing is sent until a new yes' })
  current: boolean;
}

/** The number the reader verified within 30 days (epic 03's code), masked. */
export class NotificationPhoneDto {
  @ApiProperty({ example: '+237 6•• •• •• 21' }) phoneMasked: string;
  @ApiProperty({ format: 'date-time' }) verifiedAt: string;
}

/** `GET /v1/me/notifications`: what Binah may send the reader, and to which number. */
export class MyNotificationsDto {
  @ApiProperty({ type: NotificationPhoneDto, nullable: true, description: 'null: no number verified within 30 days (or another account took it since)' })
  phone: NotificationPhoneDto | null;
  @ApiProperty({ type: NotificationConsentDto, nullable: true, description: 'null: the reader never said yes, or stopped everything' })
  consent: NotificationConsentDto | null;
  @ApiProperty({ description: 'The number answered « STOP » on WhatsApp: nothing is sent until the reader sends « START »' })
  optedOut: boolean;
  @ApiProperty({ type: [NotificationKindDto], description: 'The four kinds, always in the same order' })
  kinds: NotificationKindDto[];
}

/** `PUT /v1/me/notifications`: turn one kind on or off. */
export class SetNotificationKindDto {
  @ApiProperty({ enum: NotificationPreferenceKind, enumName: 'NotificationPreferenceKind' })
  @IsEnum(NotificationPreferenceKind)
  kind: NotificationPreferenceKind;

  @ApiProperty()
  @IsBoolean()
  enabled: boolean;
}
