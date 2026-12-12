import { Body, Controller, Get, Headers, Patch } from '@nestjs/common';
import { ApiBadRequestResponse, ApiHeader, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { SellerStoreDto, StorefrontService, UpdateStorefrontDto } from '../shops/public/index.js';

const NO_STORE = 'NO_STORE: the session’s user has no approved shop';

/**
 * « Ma vitrine » (stories 03-07 and 04-11): the seller's own shop, changed online at once. Every
 * route works on the shop owned by the session's user, never on an id the request names (the body
 * has no such field: unknown fields are refused).
 */
@ApiTags('seller')
@Roles('SELLER', 'ADMIN')
@Controller('seller/store')
export class SellerStoreController {
  constructor(private readonly storefront: StorefrontService) {}

  @Get()
  @ApiOkResponse({ type: SellerStoreDto, description: 'The live shop' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NO_STORE })
  store(@CurrentUser() user: SessionUser): Promise<SellerStoreDto> {
    return this.storefront.mine(user);
  }

  @Patch()
  @ApiHeader({ name: 'accept-language', required: false, description: "The page's language (fr or en): the tagline's and « À propos »'s, when the account has none (story 12-06)" })
  @ApiOkResponse({ type: SellerStoreDto, description: 'The shop as it is now live: the fields that differed are written and journaled (SHOP_PROFILE_CHANGED)' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED; NO_CHANGE; INVALID_SHOP_NAME' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NO_STORE })
  update(@Body() dto: UpdateStorefrontDto, @CurrentUser() user: SessionUser, @Headers('accept-language') acceptLanguage?: string): Promise<SellerStoreDto> {
    // The page's language: the tagline's and « À propos »'s when the account has none (story 12-06).
    return this.storefront.update(user, dto.changes, acceptLanguage);
  }
}
