import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import {
  CurrentUser,
  JwtAuthGuard,
  type SessionUser,
} from '../identity/public/index.js';
import {
  CreateShopApplicationDto,
  ShopApplicationDto,
} from './shop-application.dto.js';
import { ShopApplicationService } from './shop-application.service.js';

/**
 * « Ouvrir ma boutique » (story 03-01): any signed-in account, on its own application only.
 * Not under `/v1/me*`, which belongs to identity's controllers.
 */
@ApiTags('shops')
@Controller('shop-application')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
export class ShopApplicationController {
  constructor(private readonly applications: ShopApplicationService) {}

  @Get()
  @ApiOkResponse({ type: ShopApplicationDto })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'NO_APPLICATION' })
  find(@CurrentUser() user: SessionUser): Promise<ShopApplicationDto> {
    return this.applications.find(user);
  }

  @Post()
  @ApiCreatedResponse({
    type: ShopApplicationDto,
    description: 'Sent: PENDING until an admin reviews it',
  })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description:
      'VALIDATION_FAILED; INVALID_SHOP_TEXT (a control or format character in name or district); INVALID_SHOP_NAME (no Latin letter or digit); INVALID_PHONE (Cameroon only)',
  })
  @ApiForbiddenResponse({
    type: ApiErrorDto,
    description: 'EMAIL_NOT_CONFIRMED',
  })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description:
      'APPLICATION_EXISTS: one shop per account; PHONE_NOT_VERIFIED: verify the number by WhatsApp code first; PHONE_IN_USE: an approved shop of another account has it',
  })
  create(
    @CurrentUser() user: SessionUser,
    @Body() dto: CreateShopApplicationDto,
  ): Promise<ShopApplicationDto> {
    return this.applications.create(user, dto);
  }
}
