import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

/** A typed code is bounded here; its shape (six digits, ten characters) is the service's to judge, and counts as a wrong code. */
const TYPED_MAX = 32;

export class SecondFactorStatusDto {
  @ApiProperty({ description: 'An authenticator app is set up and confirmed' })
  enrolled: boolean;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'Until when this session opens the guichet: 12 hours after the code, never beyond the session' })
  validUntil: string | null;
}

export class SecondFactorSetupDto {
  @ApiProperty({ description: 'The new secret in base32, for typing into the app' })
  secret: string;

  @ApiProperty({ example: 'otpauth://totp/Binah%20Shelf:owner%40example.com?secret=…&issuer=Binah%20Shelf&algorithm=SHA1&digits=6&period=30' })
  otpauthUri: string;
}

export class SecondFactorCodeDto {
  @ApiProperty({ example: '123456', description: 'The 6 digits the app shows' })
  @IsString()
  @MaxLength(TYPED_MAX)
  code: string;
}

/** `code` or `recoveryCode`, not both. */
export class SecondFactorVerifyDto {
  @ApiPropertyOptional({ example: '123456' })
  @IsOptional()
  @IsString()
  @MaxLength(TYPED_MAX)
  code?: string;

  @ApiPropertyOptional({ example: 'K7PQ-M3XZ9R', description: 'One of the 10 recovery codes; spaces, dashes and case ignored' })
  @IsOptional()
  @IsString()
  @MaxLength(TYPED_MAX)
  recoveryCode?: string;
}

export class SecondFactorEnrolledDto {
  @ApiProperty({ type: [String], description: 'Shown once: never readable again' })
  recoveryCodes: string[];

  @ApiProperty({ type: String, format: 'date-time' })
  validUntil: string;
}

export class SecondFactorVerifiedDto {
  @ApiProperty({ type: String, format: 'date-time' })
  validUntil: string;

  @ApiProperty({ description: 'Recovery codes not used yet' })
  recoveryCodesLeft: number;
}
