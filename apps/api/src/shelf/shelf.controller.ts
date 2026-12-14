import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, type PipeTransform, Post, Put, Query, Res, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../identity/public/index.js';
import { NoFieldsDto, SeeDropsDto, SHELF_MAX, ShelfDto } from './shelf.dto.js';
import { ShelfService } from './shelf.service.js';

/** A listing id that is not a UUID: the same answer as an unknown one. */
const uuid = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'LISTING_NOT_FOUND', 'Cet exemplaire est introuvable.'),
});
/** Ids as Postgres writes them (lower case): an upper-case id finds the same row on every route. */
const lowerCase: PipeTransform<string, string> = { transform: (value) => value.toLowerCase() };

type StatusResponse = { status(code: number): unknown };

/**
 * « Mon étagère » (story 06-06). Every route is the signed-in reader's own: keyed on the
 * session (`@CurrentUser`), never on a user id from the request, which the pipe refuses.
 */
@ApiTags('shelf')
@Controller('shelf')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
@ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: a field was sent (the reader comes from the session)' })
export class ShelfController {
  constructor(private readonly shelf: ShelfService) {}

  @Get()
  @ApiOkResponse({ type: ShelfDto })
  async list(@CurrentUser() user: SessionUser, @Query() _query: NoFieldsDto): Promise<ShelfDto> {
    return { items: await this.shelf.list(user.id) };
  }

  /** The reader opened their shelf (story 11-06): the « Prix en baisse » badges they saw are gone. */
  @Post('price-drops/seen')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBody({ type: SeeDropsDto })
  @ApiNoContentResponse({ description: 'The drops shown are seen (the others stay); the alerts themselves are not changed' })
  async seeDrops(@CurrentUser() user: SessionUser, @Query() _query: NoFieldsDto, @Body() body: SeeDropsDto): Promise<void> {
    await this.shelf.seeDrops(user.id, body.listingIds.map((id) => id.toLowerCase()));
  }

  @Put(':listingId')
  @ApiBody({ type: NoFieldsDto, required: false })
  @ApiCreatedResponse({ description: 'Kept' })
  @ApiOkResponse({ description: 'Already kept: nothing changed' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'LISTING_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: `SHELF_FULL: ${SHELF_MAX} copies kept already` })
  async keep(
    @CurrentUser() user: SessionUser,
    @Param('listingId', uuid, lowerCase) id: string,
    @Query() _query: NoFieldsDto,
    @Body() _body: NoFieldsDto,
    @Res({ passthrough: true }) res: StatusResponse,
  ): Promise<void> {
    const outcome = await this.shelf.keep(user.id, id);
    res.status(outcome === 'created' ? HttpStatus.CREATED : HttpStatus.OK);
  }

  @Delete(':listingId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBody({ type: NoFieldsDto, required: false })
  @ApiNoContentResponse({ description: 'No longer kept (also when it was not)' })
  async remove(
    @CurrentUser() user: SessionUser,
    @Param('listingId', uuid, lowerCase) id: string,
    @Query() _query: NoFieldsDto,
    @Body() _body: NoFieldsDto,
  ): Promise<void> {
    await this.shelf.remove(user.id, id);
  }
}
