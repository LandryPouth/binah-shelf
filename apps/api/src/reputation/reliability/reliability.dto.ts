import { ApiProperty } from '@nestjs/swagger';
import { ReliabilityFaultKind } from '../../generated/prisma/enums.js';
import { RELIABILITY_LEVELS, type ReliabilityLevel } from './reliability-rules.js';

/**
 * No field: both reads take nothing, the reader and the shop are the session's. Any field sent (a
 * `userId` in the query) is refused by the validation pipe, never read; a body, by `NoBodyGuard`.
 */
export class NoFieldsDto {}

/** One fault that counts against the caller (or its shop): what, when, and until when. */
export class ReliabilityFaultDto {
  @ApiProperty({ enum: ReliabilityFaultKind, enumName: 'ReliabilityFaultKind' }) kind: ReliabilityFaultKind;
  @ApiProperty({ description: '0.5, 1 or 2', example: 1 }) points: number;
  @ApiProperty({ type: String, nullable: true, description: 'The order concerned; null for a removed listing' }) orderRef: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'The book of the removed listing; null otherwise' }) title: string | null;
  @ApiProperty() at: Date;
  @ApiProperty({ description: 'It stops counting after this instant' }) until: Date;
}

/** `GET /v1/me/reliability` and `GET /v1/seller/reliability`: the caller's own facts, and its level. */
export class ReliabilityDto {
  @ApiProperty({ enum: RELIABILITY_LEVELS, enumName: 'ReliabilityLevel' }) level: ReliabilityLevel;
  @ApiProperty({ description: 'Handed-over orders that count over the last 12 months' }) handedOver: number;
  @ApiProperty({ type: [ReliabilityFaultDto], description: 'The live faults, newest first, 50 at most' }) faults: ReliabilityFaultDto[];
  @ApiProperty({ description: 'Live faults beyond the 50 shown; they weigh in the level too' }) moreFaults: number;
}
