import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { Equals, IsOptional, IsString, Length } from 'class-validator';
import { NAME_MAX, PASSWORD_MAX, PASSWORD_MIN } from './auth.dto.js';
import { SOCIAL_PROVIDERS, type SocialProviderName } from './social/social.config.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** The word typed to confirm « Supprimer mon compte ». */
export const DELETE_CONFIRMATION = 'SUPPRIMER';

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
}

export class UpdateProfileDto {
  @ApiProperty({ example: 'Aïcha Ngono', minLength: 1, maxLength: NAME_MAX })
  @Transform(trim)
  @IsString()
  @Length(1, NAME_MAX)
  name: string;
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
}

/**
 * `current` is required when the account has a password; an account opened with Google
 * or Facebook must have signed in less than 10 minutes ago instead (403 `REAUTH_REQUIRED`).
 */
export class DeleteAccountDto {
  @ApiProperty({ enum: [DELETE_CONFIRMATION], description: 'The reader typed « SUPPRIMER »' })
  @Equals(DELETE_CONFIRMATION)
  confirmation: string;

  @ApiPropertyOptional({ minLength: 1, maxLength: PASSWORD_MAX })
  @IsOptional()
  @IsString()
  @Length(1, PASSWORD_MAX)
  current?: string;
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
