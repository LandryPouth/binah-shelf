import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Matches } from 'class-validator';
import { CharLength } from '../common/validation/char-length.js';
import { IDEA_PAGE_MAX, IDEA_PAGE_PATTERN, IDEA_TEXT_MAX, IDEA_TEXT_MIN, tidyIdeaText } from './idea-rules.js';

/** No control or format character but the line break (an invisible character could hide in the owner's list). */
const PLAIN_TEXT = /^(?:[^\p{Cc}\p{Cf}]|\n)*$/u;

/** `POST /v1/ideas`: the text and the page it was sent from. The author is the session's. */
export class PostIdeaDto {
  @ApiProperty({ minLength: IDEA_TEXT_MIN, maxLength: IDEA_TEXT_MAX, example: 'Pouvoir réserver un livre pour samedi' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? tidyIdeaText(value) : value))
  @IsString()
  @Matches(PLAIN_TEXT)
  @CharLength(IDEA_TEXT_MIN, IDEA_TEXT_MAX)
  text: string;

  @ApiPropertyOptional({ maxLength: IDEA_PAGE_MAX, example: '/help', description: 'The path of the site it was sent from: no host' })
  @IsOptional()
  @IsString()
  @CharLength(1, IDEA_PAGE_MAX)
  @Matches(IDEA_PAGE_PATTERN)
  page?: string;
}

/** `GET /v1/admin/ideas?state=`: the unread ones only, or every one (unread first). */
export class IdeasQueryDto {
  @ApiPropertyOptional({ enum: ['unread', 'all'], default: 'all' })
  @IsOptional()
  @IsIn(['unread', 'all'])
  state?: 'unread' | 'all';
}

export class IdeaAuthorDto {
  @ApiProperty({ nullable: true, type: String, example: 'Aïcha N.', description: 'First name and initial; null when the account is deleted' })
  name: string | null;
  @ApiProperty({ description: 'The account was deleted: the guichet shows « Compte supprimé »' })
  deleted: boolean;
}

/** An idea as the owner reads it: never the author's email nor phone. */
export class IdeaDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ description: 'Shown as plain text, never as HTML or a link' }) text: string;
  @ApiProperty({ nullable: true, type: String, example: '/help' }) page: string | null;
  @ApiProperty({ enum: ['READER', 'SELLER', 'ADMIN'], description: "The author's role when it was sent" }) role: 'READER' | 'SELLER' | 'ADMIN';
  @ApiProperty({ enum: ['fr', 'en'], nullable: true, type: String, description: "The author's language when it was sent; never translated" }) locale: 'fr' | 'en' | null;
  @ApiProperty({ type: IdeaAuthorDto }) author: IdeaAuthorDto;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) readAt: string | null;
}

export class IdeaListDto {
  @ApiProperty({ type: [IdeaDto], description: 'Unread first, then read; newest first in each' }) items: IdeaDto[];
  @ApiProperty({ description: 'Unread ideas, for the tab count' }) unreadCount: number;
}

export class IdeaUnreadCountDto {
  @ApiProperty({ description: 'Unread ideas, for the tab count' }) unreadCount: number;
}

export class IdeaSentDto {
  @ApiProperty({ format: 'uuid' }) id: string;
}
