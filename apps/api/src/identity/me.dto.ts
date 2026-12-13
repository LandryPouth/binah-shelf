import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Length, ValidateIf } from 'class-validator';
import { LOCALES, type UserLocale } from './locale.js';
import { NAME_MAX, PASSWORD_MAX, PASSWORD_MIN } from './auth.dto.js';
import { SOCIAL_PROVIDERS, type SocialProviderName } from './social/social.config.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * The word typed to confirm « Supprimer mon compte », one per language of the site (story 12-08):
 * « SUPPRIMER » on /fr, « DELETE » on /en. Either is accepted whatever the page's language: the
 * word proves intent, it is not a secret, and a reader who switches language mid-form is not refused.
 */
export const DELETE_CONFIRMATIONS = ['SUPPRIMER', 'DELETE'] as const;

/** The reader's own account, as `/account` shows it (story 02-06). */
export class AccountDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Aïcha Ngono' }) name: string;
  @ApiProperty({ example: 'aicha@example.com' }) email: string;
  @ApiProperty() emailVerified: boolean;
  /** False for an account opened with Google or Facebook that never set one. */
  @ApiProperty() hasPassword: boolean;
  @ApiProperty({ enum: SOCIAL_PROVIDERS, enumName: 'SocialProvider', isArray: true })
  providers: SocialProviderName[];
  @ApiProperty({ format: 'date-time' }) memberSince: string;
  /** The account's language (story 12-01); null until chosen or first signed in. */
  @ApiProperty({ enum: LOCALES, enumName: 'Locale', nullable: true }) locale: UserLocale | null;
}

/** A new name, a new language (story 12-01), or both; at least one (an empty body is 400). */
export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'Aïcha Ngono', minLength: 1, maxLength: NAME_MAX })
  // Required when no language is sent: a body naming nothing is refused.
  @ValidateIf((dto: UpdateProfileDto) => dto.name !== undefined || dto.locale === undefined)
  @Transform(trim)
  @IsString()
  @Length(1, NAME_MAX)
  name?: string;

  @ApiPropertyOptional({ enum: LOCALES, enumName: 'Locale' })
  // Absent is fine; `null` is not a language (review 12-01): only `fr` or `en`.
  @ValidateIf((dto: UpdateProfileDto) => dto.locale !== undefined)
  @IsIn(LOCALES)
  locale?: UserLocale;
}

/**
 * `current` is required when the account has a password; an account opened with Google
 * or Facebook sets its first one without it, within 10 minutes of signing in with that
 * service on this session (403 `REAUTH_REQUIRED` otherwise).
 */
export class ChangePasswordDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: PASSWORD_MAX })
  @IsOptional()
  @IsString()
  @Length(1, PASSWORD_MAX)
  current?: string;

  @ApiProperty({ minLength: PASSWORD_MIN, maxLength: PASSWORD_MAX })
  @IsString()
  @Length(PASSWORD_MIN, PASSWORD_MAX)
  new: string;

  /**
   * The language of the page that asked (review 12-02 round 2, P2-1), sent by the web: an account
   * without one hears it. Without it, `Accept-Language` decides.
   */
  @ApiPropertyOptional({ enum: LOCALES, enumName: 'Locale' })
  @ValidateIf((dto: { locale?: unknown }) => dto.locale !== undefined)
  @IsIn(LOCALES)
  locale?: UserLocale;
}

/**
 * `current` is required when the account has a password; an account opened with Google
 * or Facebook must have signed in less than 10 minutes ago instead (403 `REAUTH_REQUIRED`).
 */
export class DeleteAccountDto {
  @ApiProperty({ enum: DELETE_CONFIRMATIONS, description: 'The reader typed « SUPPRIMER » (/fr) or « DELETE » (/en), in capitals' })
  @IsIn(DELETE_CONFIRMATIONS)
  confirmation: string;

  @ApiPropertyOptional({ minLength: 1, maxLength: PASSWORD_MAX })
  @IsOptional()
  @IsString()
  @Length(1, PASSWORD_MAX)
  current?: string;

  /**
   * The language of the page that asked (review 12-02 round 2, P2-1), sent by the web: an account
   * without one hears it. Without it, `Accept-Language` decides.
   */
  @ApiPropertyOptional({ enum: LOCALES, enumName: 'Locale' })
  @ValidateIf((dto: { locale?: unknown }) => dto.locale !== undefined)
  @IsIn(LOCALES)
  locale?: UserLocale;
}

/** The answer of a password change. */
export class PasswordChangedDto {
  /** False when this device was not kept (no refresh cookie of this session): the cookies are cleared, sign in again. */
  @ApiProperty() staysSignedIn: boolean;
}

/** One signed-in device: a live session of the reader. */
export class DeviceSessionDto {
  @ApiProperty() id: string;
  /** « Chrome · Android »; null when the browser could not be told (« Appareil inconnu »). */
  @ApiProperty({ type: String, nullable: true, example: 'Chrome · Android' }) device: string | null;
  @ApiProperty({ format: 'date-time' }) lastUsedAt: string;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  /** The session of this request: « cet appareil ». */
  @ApiProperty() current: boolean;
}

/** « Renvoyer le lien »: only the page's language (review 12-02 round 2, P2-1), optional. */
export class ResendConfirmationDto {
  /**
   * The language of the page that asked (review 12-02 round 2, P2-1), sent by the web: an account
   * without one hears it. Without it, `Accept-Language` decides.
   */
  @ApiPropertyOptional({ enum: LOCALES, enumName: 'Locale' })
  @ValidateIf((dto: { locale?: unknown }) => dto.locale !== undefined)
  @IsIn(LOCALES)
  locale?: UserLocale;
}
