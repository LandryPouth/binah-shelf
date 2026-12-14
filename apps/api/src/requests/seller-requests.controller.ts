import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { PerUserLimit } from '../common/throttler/user-throttler.guard.js';
import {
  CurrentUser,
  Roles,
  type SessionUser,
} from '../identity/public/index.js';
import {
  SellerRequestsCountDto,
  SellerRequestsDto,
  SellerRequestsQueryDto,
} from './requests.dto.js';
import { SellerRequestsService } from './seller-requests.service.js';

const NOT_APPROVED = 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the caller has no shop, or it is not approved';

/** An id that is not a UUID names no request. */
const requestIdPipe = new ParseUUIDPipe({
  exceptionFactory: () => new ApiError(HttpStatus.NOT_FOUND, 'REQUEST_NOT_FOUND', 'Cette demande est introuvable.'),
});

/**
 * « Demandes des lecteurs » (stories 11-01, 11-05, 11-09): the caller's approved shop only; no shop id
 * anywhere. « Je l'ai » is no route here since 11-09: the shop publishes a copy from the studio, on a
 * draft that names the request (`requestId`), and the publish answers it.
 */
@ApiTags('seller')
@Roles('SELLER')
@Controller('seller/requests')
export class SellerRequestsController {
  constructor(private readonly requests: SellerRequestsService) {}

  @Get()
  @ApiOkResponse({
    type: SellerRequestsDto,
    description:
      'The open requests of the shop’s city in the tab (story 11-05), most wanted first, with the four tabs’ counts; never the reader. Opening it is the shop’s visit: the navigation’s count starts again',
  })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: an unknown tab' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  list(@CurrentUser() user: SessionUser, @Query() query: SellerRequestsQueryDto): Promise<SellerRequestsDto> {
    return this.requests.list(user.id, query.tab);
  }

  @Get('count')
  @ApiOkResponse({ type: SellerRequestsCountDto, description: '« Demandes » in the navigation (story 11-05): new open requests of the city since the shop’s last visit, not answered' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  async count(@CurrentUser() user: SessionUser): Promise<SellerRequestsCountDto> {
    return { fresh: await this.requests.freshCount(user.id) };
  }

  @Post(':id/report')
  @HttpCode(HttpStatus.NO_CONTENT)
  @PerUserLimit('perUserRequestReport')
  @ApiNoContentResponse({ description: '« Signaler » (story 11-05): the owner reads it in the journal; the request stays (only the owner hides one). Reported twice: one line' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: NOT_APPROVED })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'REQUEST_NOT_FOUND: unknown, of another city, no longer open, hidden, or past its 60 days' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 10 reports a minute from one account (`Retry-After`)' })
  async report(@CurrentUser() user: SessionUser, @Param('id', requestIdPipe) id: string): Promise<void> {
    await this.requests.report(user.id, id.toLowerCase());
  }
}
