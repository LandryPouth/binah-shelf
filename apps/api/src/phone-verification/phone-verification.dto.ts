import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';

/** `POST /v1/phone-verifications`: the number as typed; the service normalises it (Cameroon). */
export class RequestPhoneCodeDto {
  @ApiProperty({ example: '6 99 12 40 21', maxLength: 32 })
  @IsString()
  @Length(1, 32)
  phone: string;
}

/** `POST /v1/phone-verifications/check`: exactly six ASCII digits (a malformed code costs no try). */
export class CheckPhoneCodeDto {
  @ApiProperty({ example: '471905', pattern: '^[0-9]{6}$' })
  @IsString()
  @Matches(/^[0-9]{6}$/)
  code: string;
}

/** `POST /v1/phone-verifications/callback`: « Être rappelé par l'équipe » on this number. */
export class PhoneCallbackDto extends RequestPhoneCodeDto {}

/** A code was sent. Never the code nor the full number. */
export class PhoneCodeSentDto {
  @ApiProperty({ example: '+237 6•• •• •• 21' }) phoneMasked: string;
  @ApiProperty({ format: 'date-time', description: 'The code dies at this time (10 minutes).' })
  expiresAt: string;
  @ApiProperty({ format: 'date-time', description: '« Renvoyer » to this number is allowed from this time (60 s).' })
  resendAfter: string;
}

/** The right code: the number is verified for this account. */
export class PhoneVerifiedDto {
  @ApiProperty({ example: '+237 6•• •• •• 21' }) phoneMasked: string;
  @ApiProperty({ format: 'date-time' }) verifiedAt: string;
}
