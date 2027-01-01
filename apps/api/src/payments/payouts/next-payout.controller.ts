import { Controller, Get } from '@nestjs/common';
import { ApiForbiddenResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../../identity/public/index.js';
import { NextPayoutDto } from './next-payout.dto.js';
import { NextPayout } from './next-payout.service.js';

/** « Mon argent » › Prochain versement (story 08-06): the session user's own shop, never one the request names. */
@ApiTags('seller')
@Roles('SELLER', 'ADMIN')
@Controller('seller/payouts')
export class SellerPayoutsController {
  constructor(private readonly payouts: NextPayout) {}

  @Get('next')
  @ApiOkResponse({ type: NextPayoutDto, description: 'What leaves at the next 10:00, or why nothing does; also while the shop is suspended. Every number masked' })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: 'SHOP_NOT_APPROVED: the session’s user owns no approved or suspended shop' })
  next(@CurrentUser() user: SessionUser): Promise<NextPayoutDto> {
    return this.payouts.read(user.id);
  }
}
