import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, Length, Matches } from 'class-validator';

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
  @ApiProperty({ format: 'uuid', description: 'This send: `GET /v1/phone-verifications/current?id=` follows it.' })
  id: string;
  @ApiProperty({ example: '+237 6•• •• •• 21' }) phoneMasked: string;
  @ApiProperty({ format: 'date-time', description: 'The code dies at this time (10 minutes).' })
  expiresAt: string;
  @ApiProperty({ format: 'date-time', description: '« Renvoyer » to this number is allowed from this time (60 s).' })
  resendAfter: string;
}

/** `GET /v1/phone-verifications/current?id=`: which send to follow (the latest without it). */
export class CurrentPhoneCodeQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  id?: string;
}

/** `GET /v1/phone-verifications/current`: a sent code of the account and what WhatsApp said of it. */
export class CurrentPhoneCodeDto extends PhoneCodeSentDto {
  @ApiProperty({
    enum: ['SENT', 'DELIVERED', 'READ', 'FAILED'],
    enumName: 'PhoneDeliveryStatus',
    description: 'From Meta’s signed webhook: SENT until it says more; only moves forward; FAILED only from SENT; DELIVERED, READ and FAILED are final for a failure.',
  })
  deliveryStatus: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
  @ApiProperty({
    enum: ['NOT_ON_WHATSAPP', 'UNDELIVERABLE', 'OTHER'],
    enumName: 'PhoneDeliveryFailure',
    nullable: true,
    description: 'Why WhatsApp could not deliver it, with FAILED only.',
  })
  deliveryError: 'NOT_ON_WHATSAPP' | 'UNDELIVERABLE' | 'OTHER' | null;
}

/** The right code: the number is verified for this account. */
export class PhoneVerifiedDto {
  @ApiProperty({ example: '+237 6•• •• •• 21' }) phoneMasked: string;
  @ApiProperty({ format: 'date-time' }) verifiedAt: string;
}

/** The account's own verified number: its owner typed it, so it is given back whole. */
export class VerifiedPhoneDto {
  @ApiProperty({ example: '+237699124021', description: 'E.164, sent with the application.' }) phone: string;
  @ApiProperty({ example: '+237 6•• •• •• 21' }) phoneMasked: string;
  @ApiProperty({ format: 'date-time' }) verifiedAt: string;
}

/** `GET /v1/phone-verifications`: the number this account verified within 30 days, if any. */
export class MyPhoneDto {
  @ApiProperty({ type: VerifiedPhoneDto, nullable: true }) verified: VerifiedPhoneDto | null;
}

/** « Être rappelé par l'équipe » recorded. */
export class PhoneCallbackRequestedDto {
  @ApiProperty({ example: '+237 6•• •• 00 00' }) phoneMasked: string;
  @ApiProperty({ description: 'true when it replaced the request of another number made the same day' })
  replaced: boolean;
}
