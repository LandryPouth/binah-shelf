import { Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import {
  ReviewedShopDto,
  ShopApplicationListDto,
  ShopApplicationsQueryDto,
  ShopReviewService,
} from '../shops/public/index.js';

/** A route id that is not a UUID: the same 404 as an unknown one, in the API's shape. */
const shopId = new ParseUUIDPipe({
  exceptionFactory: () =>
    new ApiError(HttpStatus.NOT_FOUND, 'APPLICATION_NOT_FOUND', 'Cette demande de boutique est introuvable.'),
});

/** The guichet's shop applications (story 03-01: the queue and approval; story 03-04 adds the rest). */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/shop-applications')
export class ShopApplicationsController {
  constructor(private readonly review: ShopReviewService) {}

  @Get()
  @ApiOkResponse({ type: ShopApplicationListDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: an unknown status' })
  async list(@Query() query: ShopApplicationsQueryDto): Promise<ShopApplicationListDto> {
    return { items: await this.review.queue(query.status ?? 'PENDING') };
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: ReviewedShopDto, description: 'Approved: the shop is public, its owner a seller' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'APPLICATION_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'NOT_PENDING (already reviewed), or OWNER_GONE (account deleted)' })
  approve(@Param('id', shopId) id: string, @CurrentUser() admin: SessionUser): Promise<ReviewedShopDto> {
    return this.review.approve(id, admin);
  }
}
