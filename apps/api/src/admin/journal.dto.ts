import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { JOURNAL_KINDS, type JournalKind } from './journal-kinds.js';

/** `GET /v1/admin/journal?kind=&subject=&cursor=`: a chip, one subject, and where the previous page stopped. */
export class JournalQueryDto {
  @ApiPropertyOptional({ enum: JOURNAL_KINDS, enumName: 'JournalKind', description: 'A chip; absent: « Tout »' })
  @IsOptional()
  @IsIn(JOURNAL_KINDS)
  kind?: JournalKind;

  @ApiPropertyOptional({ format: 'uuid', description: 'Only the lines about this shop or account' })
  @IsOptional()
  @IsUUID()
  subject?: string;

  @ApiPropertyOptional({ description: 'The `nextCursor` of the previous page' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  cursor?: string;
}

export class JournalActorDto {
  @ApiProperty({ enum: ['you', 'system', 'account', 'deleted'], description: '« Vous », « Système », a name, or « Compte supprimé »' })
  type: 'you' | 'system' | 'account' | 'deleted';
  @ApiProperty({ nullable: true, type: String, example: 'Joël T.', description: 'First name and initial, for `account` only' })
  name: string | null;
}

export class JournalSubjectDto {
  @ApiProperty({ enum: ['shop', 'account', 'edition', 'order', 'setting', 'other'] })
  type: 'shop' | 'account' | 'edition' | 'order' | 'setting' | 'other';
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({
    nullable: true,
    type: String,
    example: 'Librairie Le Baobab',
    description: "A shop's name, an account's first name and initial, an edition's ISBN; null for a deleted account or a setting",
  })
  name: string | null;
  @ApiProperty({ description: "A shop whose application waits in the guichet's queue: its name opens the detail" })
  openable: boolean;
  @ApiPropertyOptional({ format: 'uuid', description: 'An order line about a dispute (`DISPUTE_*`, story 09-05): the dispute the line opens in « Litiges »' })
  disputeId?: string;
}

/** One changed field: « Statut : En attente → Validée ». A phone number is masked; internal ids are left out. */
export class JournalChangeDto {
  @ApiProperty({ example: 'status' }) field: string;
  @ApiProperty({ nullable: true, type: String, example: 'PENDING' }) before: string | null;
  @ApiProperty({ nullable: true, type: String, example: 'APPROVED' }) after: string | null;
}

/** A line of the owner's « Journal » (story 10-02, rule D1): the code, never a French label (the web names it). */
export class JournalLineDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'SHOP_APPROVED' }) action: string;
  @ApiProperty({ enum: JOURNAL_KINDS, enumName: 'JournalKind', nullable: true, description: 'Null: a code no chip lists' })
  kind: JournalKind | null;
  @ApiProperty({ type: JournalActorDto }) actor: JournalActorDto;
  @ApiProperty({ type: JournalSubjectDto }) subject: JournalSubjectDto;
  @ApiProperty({ nullable: true, type: String }) reason: string | null;
  @ApiProperty({ type: [JournalChangeDto] }) changes: JournalChangeDto[];
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: string;
}

export class JournalPageDto {
  @ApiProperty({ type: [JournalLineDto], description: 'Newest first, at most 50' }) items: JournalLineDto[];
  @ApiProperty({ nullable: true, type: String, description: '« Plus ancien »: the cursor of the next page; null on the last one' })
  nextCursor: string | null;
}
