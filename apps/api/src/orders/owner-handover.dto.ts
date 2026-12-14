import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';
import { CharLength } from '../common/validation/char-length.js';
import { HandoverMode, OrderStatus } from '../generated/prisma/enums.js';

/** The owner's reason for a handover confirmed by hand (story 09-03): 10 to 300 characters. */
export const OWNER_HANDOVER_REASON_MIN = 10;
export const OWNER_HANDOVER_REASON_MAX = 300;

/** Trimmed, inner spaces and line breaks collapsed: the reason is one paragraph of plain text. */
const tidy = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value);
/** No control or format character (zero-width, bidi override) once tidied. */
const PLAIN_TEXT = /^[^\p{Cc}\p{Cf}]*$/u;

/** `POST /v1/admin/orders/{ref}/handover`: why the owner confirms it, journaled as typed. */
export class OwnerHandoverDto {
  @ApiProperty({ minLength: OWNER_HANDOVER_REASON_MIN, maxLength: OWNER_HANDOVER_REASON_MAX, example: 'Client sans téléphone, remise vue en boutique' })
  @Transform(tidy)
  @IsString()
  @CharLength(OWNER_HANDOVER_REASON_MIN, OWNER_HANDOVER_REASON_MAX)
  @Matches(PLAIN_TEXT, { message: '$property must not hold a hidden character' })
  reason: string;
}

/**
 * One order as the owner's desk reads it (story 09-03, `GET /v1/admin/orders/{ref}`): what the
 * owner needs to confirm a handover by hand. Never the code, never the reader's phone or address.
 */
export class OwnerOrderDto {
  @ApiProperty({ example: 'BNH-0712-0001', pattern: '^BNH-\\d{4}-\\d{4}$' }) ref: string;
  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus' }) status: OrderStatus;
  @ApiProperty({ enum: HandoverMode, enumName: 'HandoverMode' }) mode: HandoverMode;
  @ApiProperty({ example: 'Page 237', description: 'The shop, as the order froze it' }) shopName: string;
  @ApiProperty({ example: 'Bastos' }) shopDistrict: string;
  @ApiProperty({ type: [String], example: ['L’Aventure ambiguë'] }) titles: string[];
  @ApiProperty({ example: 13000 }) totalXaf: number;
  @ApiProperty({ type: Date, nullable: true, description: '« Colis prêt »' }) readyAt: Date | null;
  @ApiProperty({ type: Date, nullable: true }) handedOverAt: Date | null;
  @ApiProperty({ description: 'Confirmed by the owner by hand' }) handedOverByAdmin: boolean;
  @ApiProperty({ description: 'The code is blocked after 3 locks: only a new code, or the owner, ends it' }) handoverBlocked: boolean;
  @ApiProperty({ type: Number, nullable: true, minimum: 0, maximum: 3, description: 'New codes the reader may still ask (review 2, P3): 0 means only the owner can end a blocked code. Null unless READY_FOR_HANDOVER' })
  renewalsLeft: number | null;
}
