import { Controller, Delete, HttpCode, HttpStatus, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiNoContentResponse, ApiNotFoundResponse, ApiTags } from '@nestjs/swagger';
import { AuditService } from '../audit/public/index.js';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { referenceDecided, removeTitleAlias } from '../catalog/public/index.js';
import { onceMoreIfCrossed } from '../common/errors/crossed-transaction.js';
import { TitlesSeparatedHooks } from './titles-separated-hooks.js';

const aliasNotFound = () => new ApiError(HttpStatus.NOT_FOUND, 'ALIAS_NOT_FOUND', 'Ce titre n’existe plus.');
const aliasIdPipe = new ParseUUIDPipe({ exceptionFactory: aliasNotFound });

/**
 * « Retirer ce titre » (story 15-03), from a book page seen as admin: no queue, no page of its own,
 * after the fact only. The title becomes a tombstone (never matched, never written again by a seller,
 * a catalogue match or an open source), with the reverse title of the book it linked; journaled.
 * Story 15-12: two titles that were one book are separated until the owner joins them again, and `requests` hears of it in
 * the same transaction (run once more when Postgres breaks a deadlock against it).
 * It lives in listings, beside the sellers' title suggestions: the desk (admin/) never reads the catalogue
 * (`admin-no-catalog-listings`), and the catalogue never reads identity (`catalog-no-shelf-no-identity`).
 */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/title-aliases')
export class TitleAliasesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly separated: TitlesSeparatedHooks,
  ) {}

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Removed from every printing of the book, with the linked books\' reverse titles; one `TITLE_ALIAS_REMOVED` journal line' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'ALIAS_NOT_FOUND: unknown, or already removed' })
  async remove(@Param('id', aliasIdPipe) id: string, @CurrentUser() admin: SessionUser): Promise<void> {
    await onceMoreIfCrossed(
      () => this.prisma.$transaction(async (tx) => {
        const removed = await removeTitleAlias(tx, id, admin.id);
        if (!removed) throw aliasNotFound();
        if (removed.separated.length > 0) await this.separated.run(tx, removed.separated);
        await this.audit.record(tx, {
          actorId: admin.id,
          action: 'TITLE_ALIAS_REMOVED',
          subjectType: 'BookTitleAlias',
          subjectId: id,
          before: { ...removed.before, removedAt: null },
          after: {
            removedAt: removed.removedAt.toISOString(),
            removedBy: admin.id,
            reverseAliasRemoved: removed.reverseId,
            ...(removed.others.length > 0 && { otherPrintingsRemoved: removed.others }),
          },
        });
      }),
      referenceDecided,
    );
  }
}
