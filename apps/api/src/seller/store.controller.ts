import { Body, Controller, Get, Headers, Patch } from '@nestjs/common';
import { ApiBadRequestResponse, ApiForbiddenResponse, ApiHeader, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { SellerStoreDto, SellerSuspensionDto, ShopSuspensionService, StorefrontService, UpdateStorefrontDto } from '../shops/public/index.js';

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
  constructor(
    private readonly storefront: StorefrontService,
    private readonly suspensions: ShopSuspensionService,
  ) {}

  @Get()
  @ApiOkResponse({ type: SellerStoreDto, description: 'The live shop' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NO_STORE })
  store(@CurrentUser() user: SessionUser): Promise<SellerStoreDto> {
    return this.storefront.mine(user);
  }

  /** Story 10-03: why the shop is suspended and since when, for « Ma boutique » (its writes are refused meanwhile). */
  @Get('suspension')
  @ApiOkResponse({ type: SellerSuspensionDto, description: 'The suspension: since when, and the reason as the owner typed it' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'NOT_SUSPENDED: the session’s user has no suspended shop' })
  async suspension(@CurrentUser() user: SessionUser): Promise<SellerSuspensionDto> {
    const { since, reason } = await this.suspensions.mine(user.id);
    return { since: since.toISOString(), reason };
  }

  @Patch()
  @ApiHeader({ name: 'accept-language', required: false, description: "The page's language (fr or en): the tagline's and « À propos »'s, when the account has none (story 12-06)" })
  @ApiOkResponse({ type: SellerStoreDto, description: 'The shop as it is now live: the fields that differed are written and journaled (SHOP_PROFILE_CHANGED)' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED; NO_CHANGE; INVALID_SHOP_NAME' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: NO_STORE })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: 'FORBIDDEN (not a seller); SHOP_NOT_APPROVED: the shop is suspended (story 10-03)' })
  update(@Body() dto: UpdateStorefrontDto, @CurrentUser() user: SessionUser, @Headers('accept-language') acceptLanguage?: string): Promise<SellerStoreDto> {
    // The page's language: the tagline's and « À propos »'s when the account has none (story 12-06).
    return this.storefront.update(user, dto.changes, acceptLanguage);
  }
}
