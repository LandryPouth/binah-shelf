import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { ApiConflictResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AuditService } from '../audit/public/index.js';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { onceMoreIfCrossed } from '../common/errors/crossed-transaction.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { JoinTitlesDto, linkTitles, referenceDecided, titleCandidates, TitleCandidatesDto, TitleCandidatesQueryDto } from '../catalog/public/index.js';

/**
 * « Réunir avec un autre titre » (story 15-16), from a book page seen as admin: the owner picks the
 * same book's title in the other language among the catalogue's books, never typed. No queue and no
 * page of its own. The link is sure alone and lifts an earlier removal; journaled. Nothing to tell
 * `requests`: its sweep finds the late link, and what an answer is of is read at the time.
 * Beside « Retirer ce titre » (`title-alias-removal.controller.ts`), for the same boundaries.
 */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/title-links')
export class TitleLinksController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get('candidates')
  @ApiOkResponse({ type: TitleCandidatesDto })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'BOOK_NOT_FOUND: no book at that address' })
  candidates(@Query() query: TitleCandidatesQueryDto): Promise<TitleCandidatesDto> {
    return titleCandidates(this.prisma, query.slug);
  }

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'The two are one book, by the owner’s link; one `TITLE_ALIAS_ADDED` journal line, none when the owner had joined them already' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'BOOK_NOT_FOUND: no book at one of the two addresses' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'TITLES_NOT_LINKABLE, TITLE_ALREADY_JOINED' })
  async join(@Body() body: JoinTitlesDto, @CurrentUser() admin: SessionUser): Promise<void> {
    await onceMoreIfCrossed(
      () => this.prisma.$transaction(async (tx) => {
        const link = await linkTitles(tx, body.slug, body.otherSlug);
        if (!link) return;
        await this.audit.record(tx, {
          actorId: admin.id,
          action: 'TITLE_ALIAS_ADDED',
          subjectType: 'BookTitleAlias',
          subjectId: link.aliasId,
          after: {
            bookId: link.book.id,
            title: link.book.title,
            linkedBookId: link.linked.id,
            linkedTitle: link.linked.title,
            reverseAliasId: link.reverseId,
            ...(link.removalsLifted.length > 0 && { removalsLifted: link.removalsLifted }),
            ...(link.earlierLinksRemoved.length > 0 && { earlierLinksRemoved: link.earlierLinksRemoved }),
          },
        });
      }),
      referenceDecided,
    );
  }
}
