import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { ApiBadRequestResponse, ApiForbiddenResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiErrorDto } from '../../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../../identity/public/index.js';
import { NoBodyGuard } from './no-body.guard.js';
import { NoFieldsDto, ReliabilityDto } from './reliability.dto.js';
import { ReliabilityService } from './reliability.service.js';

/** « Fiabilité de la boutique » (story 18-01): the caller's own shop only, suspended or not. */
@ApiTags('reliability')
@Roles('SELLER')
@Controller('seller/reliability')
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
export class SellerReliabilityController {
  constructor(private readonly reliability: ReliabilityService) {}

  @Get()
  @UseGuards(NoBodyGuard)
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ReliabilityDto, description: 'The shop’s own level, counted orders and faults; `Cache-Control: no-store`' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: the route takes no parameter' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: 'FORBIDDEN: not a seller; SHOP_NOT_APPROVED: no approved or suspended shop' })
  shop(@CurrentUser() user: SessionUser, @Query() _query: NoFieldsDto): Promise<ReliabilityDto> {
    return this.reliability.ofShop(user.id);
  }
}
