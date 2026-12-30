import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { Allow, IsEmail, IsIn, IsString, Length, MaxLength, ValidateIf } from 'class-validator';
import { LOCALES, type UserLocale } from './locale.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
/** An email as stored: trimmed, lowercased (`User_email_lower_check`). */
export const normaliseEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export const PASSWORD_MIN = 8;
/** Bounds the hashing work a request can ask for. */
export const PASSWORD_MAX = 128;
export const NAME_MAX = 80;

class EmailDto {
  @ApiProperty({ example: 'aicha@example.com' })
  @Transform(normaliseEmail)
  // ASCII local part: what the database's lower() and JS agree on (User_email_lower_check).
  @IsEmail({ allow_utf8_local_part: false })
  @MaxLength(254)
  email: string;
}

/** Any password up to the cap: a short wrong one is a 401, like any wrong one. */
export class LoginDto extends EmailDto {
  @ApiProperty({ minLength: 1, maxLength: PASSWORD_MAX })
  @IsString()
  @Length(1, PASSWORD_MAX)
  password: string;
}

export class RegisterDto extends EmailDto {
  @ApiProperty({ minLength: PASSWORD_MIN, maxLength: PASSWORD_MAX })
  @IsString()
  @Length(PASSWORD_MIN, PASSWORD_MAX)
  password: string;

  @ApiProperty({ example: 'Aïcha Bello', minLength: 1, maxLength: NAME_MAX })
  @Transform(trim)
  @IsString()
  @Length(1, NAME_MAX)
  name: string;

  /**
   * The language of the page that signed up (story 12-01, R4), sent by the web: the account is
   * recorded in it, whatever the browser's own settings. Without it, `Accept-Language` decides.
   */
  @ApiPropertyOptional({ enum: LOCALES, enumName: 'Locale' })
  @ValidateIf((dto: RegisterDto) => dto.locale !== undefined)
  @IsIn(LOCALES)
  locale?: UserLocale;

  /**
   * « J’accepte les conditions d’utilisation et la politique de confidentialité » (story 13-03).
   * Anything but `true` is 400 `TERMS_REQUIRED`, said by the service: not a validation rule.
   */
  @ApiProperty({ type: Boolean, description: 'The box is ticked; anything but true is 400 TERMS_REQUIRED' })
  @Allow()
  acceptTerms: boolean;

  /** The version the page showed: another than the server's is 409 `TERMS_VERSION_CHANGED`. */
  @ApiProperty({ type: String, description: 'The terms version shown; not the current one: 409 TERMS_VERSION_CHANGED' })
  @Allow()
  termsVersion: string;
}

/** `POST /v1/me/terms`: the same box, on the acceptance step (story 13-03). */
export class AcceptTermsDto {
  @ApiProperty({ type: Boolean, description: 'The box is ticked; anything but true is 400 TERMS_REQUIRED' })
  @Allow()
  acceptTerms: boolean;

  /** The version the step showed: another than the server's is 409 `TERMS_VERSION_CHANGED`. */
  @ApiProperty({ type: String, description: 'The terms version shown; not the current one: 409 TERMS_VERSION_CHANGED' })
  @Allow()
  termsVersion: string;
}

export enum UserRoleDto {
  READER = 'READER',
  SELLER = 'SELLER',
  ADMIN = 'ADMIN',
}

/** The signed-in user: what `/v1/auth/me`, sign-up and sign-in answer. Never a token. */
export class SessionUserDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'Aïcha Bello' }) name: string;
  @ApiProperty({ example: 'aicha@example.com' }) email: string;
  @ApiProperty({ enum: UserRoleDto, enumName: 'UserRole' }) role: UserRoleDto;
  @ApiProperty() emailVerified: boolean;
  /** The account's language (story 12-01); null until chosen or first signed in. */
  @ApiProperty({ enum: LOCALES, enumName: 'Locale', nullable: true }) locale: UserLocale | null;
  /** False: the current terms are not accepted yet, and every other route answers 403 (story 13-03). */
  @ApiProperty() termsAccepted: boolean;
}
