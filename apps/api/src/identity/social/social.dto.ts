import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length, MaxLength } from 'class-validator';
import { normaliseEmail } from '../auth.dto.js';
import { SOCIAL_PROVIDERS, type SocialProviderName } from './social.config.js';

/** The sign-in services this server has keys for: the Connexion page shows only these. */
export class SocialProvidersDto {
  @ApiProperty({ enum: SOCIAL_PROVIDERS, enumName: 'SocialProvider', isArray: true })
  providers: SocialProviderName[];
}

/** The address typed on `/complete-email` when the provider gave none Binah can trust. */
export class SocialEmailDto {
  @ApiProperty({ example: 'aicha@example.com' })
  @Transform(normaliseEmail)
  @IsEmail({ allow_utf8_local_part: false })
  @MaxLength(254)
  email: string;
}

export class SocialEmailConfirmDto {
  @ApiProperty({ description: 'The token of the `/complete-email?token=` link', maxLength: 200 })
  @IsString()
  @Length(1, 200)
  token: string;
}

/** Signed in (the session cookies are set): where to go now, a path of this site. */
export class SocialSignedInDto {
  @ApiProperty({ example: '/books/le-ventre-de-l-atlantique' })
  next: string;
}

/** A sign-in waiting for a confirmed address in this browser; both null when none waits. */
export class SocialPendingDto {
  @ApiProperty({ enum: SOCIAL_PROVIDERS, enumName: 'SocialProvider', nullable: true })
  provider: SocialProviderName | null;

  @ApiProperty({ type: String, nullable: true, description: 'The address the provider gave (unverified), or the one typed' })
  email: string | null;
}
