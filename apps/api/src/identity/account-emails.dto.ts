import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length, MaxLength } from 'class-validator';
import { PASSWORD_MAX, PASSWORD_MIN } from './auth.dto.js';

const normaliseEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/** A token is 43 characters; anything up to 200 reaches the lookup and is simply not found. */
const TOKEN_MAX = 200;

export class ForgotPasswordDto {
  @ApiProperty({ example: 'aicha@example.com' })
  @Transform(normaliseEmail)
  @IsEmail({ allow_utf8_local_part: false })
  @MaxLength(254)
  email: string;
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
