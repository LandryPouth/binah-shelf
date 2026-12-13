import { Controller, Delete, HttpCode, HttpStatus, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiNoContentResponse, ApiNotFoundResponse, ApiTags } from '@nestjs/swagger';
import { EditionCovers } from './covers/edition-covers.service.js';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';

const editionIdPipe = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'EDITION_NOT_FOUND', 'Ce livre est introuvable dans le catalogue.'),
});

/**
 * « Retirer cette couverture » (story 15-01): the only admin action of the covers, rare (a
 * publisher's takedown request), from the book page. No list, no queue.
 */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/editions')
export class EditionCoversController {
  constructor(private readonly covers: EditionCovers) {}

  @Delete(':id/cover')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({
    description: 'The edition\'s cover is REMOVED (never looked up again), its Cloudinary copy destroyed, the journal names the admin (`EDITION_COVER_REMOVED`). Copies published with it alone stay published and show the generated cover',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'EDITION_NOT_FOUND: unknown, or an edition without ISBN' })
  async remove(@CurrentUser() admin: SessionUser, @Param('id', editionIdPipe) id: string): Promise<void> {
    await this.covers.remove(id, admin.id);
  }
}
