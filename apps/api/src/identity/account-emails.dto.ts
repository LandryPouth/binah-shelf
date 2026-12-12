import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsString, Length, MaxLength, ValidateIf } from 'class-validator';
import { LOCALES, type UserLocale } from './locale.js';
import { normaliseEmail, PASSWORD_MAX, PASSWORD_MIN } from './auth.dto.js';

/** A token is 43 characters; anything up to 200 reaches the lookup and is simply not found. */
const TOKEN_MAX = 200;

export class ForgotPasswordDto {
  @ApiProperty({ example: 'aicha@example.com' })
  @Transform(normaliseEmail)
  @IsEmail({ allow_utf8_local_part: false })
  @MaxLength(254)
  email: string;

  /**
   * The language of the page that asked (review 12-02 round 1, P2-1), sent by the web: an account
   * without one, or an address with no account yet, hears it. Without it, `Accept-Language` decides.
   */
  @ApiPropertyOptional({ enum: LOCALES, enumName: 'Locale' })
  @ValidateIf((dto: ForgotPasswordDto) => dto.locale !== undefined)
  @IsIn(LOCALES)
  locale?: UserLocale;
}

export class ResetPasswordDto {
  @ApiProperty({ description: 'The token of the `/reset-password?token=` link', maxLength: TOKEN_MAX })
  @IsString()
  @Length(1, TOKEN_MAX)
  token: string;

  @ApiProperty({ minLength: PASSWORD_MIN, maxLength: PASSWORD_MAX })
  @IsString()
  @Length(PASSWORD_MIN, PASSWORD_MAX)
  password: string;
}

export class ConfirmEmailDto {
  @ApiProperty({ description: 'The token of the `/confirm-email?token=` link', maxLength: TOKEN_MAX })
  @IsString()
  @Length(1, TOKEN_MAX)
  token: string;
}
