import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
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
  SubmitShopApplicationDto,
  UpdateShopApplicationDto,
} from './shop-application.dto.js';
import { ShopApplicationService } from './shop-application.service.js';

/**
 * « Ouvrir ma boutique » (stories 03-01, 03-03): any signed-in account, on its own application
 * only — no id in any route. A draft, saved at each step, then sent.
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
  @ApiHeader({ name: 'accept-language', required: false, description: "The page's language (fr or en): the tagline's, when the account has none (story 12-06)" })
  @ApiCreatedResponse({
    type: ShopApplicationDto,
    description: 'The draft (DRAFT), created at step 2’s first « Continuer »',
  })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description:
      'VALIDATION_FAILED; INVALID_SHOP_TEXT (a control or format character in a text); INVALID_SHOP_NAME (no Latin letter or digit)',
  })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description: 'APPLICATION_EXISTS: one shop per account',
  })
  create(
    @CurrentUser() user: SessionUser,
    @Body() dto: CreateShopApplicationDto,
    @Headers('accept-language') acceptLanguage?: string,
  ): Promise<ShopApplicationDto> {
    // The page's language: the tagline's when the account has none (story 12-06).
    return this.applications.create(user, dto, acceptLanguage);
  }

  @Patch()
  @ApiHeader({ name: 'accept-language', required: false, description: "The page's language (fr or en): the tagline's, when the account has none (story 12-06)" })
  @ApiOkResponse({
    type: ShopApplicationDto,
    description: 'Saved; only while DRAFT or CHANGES_REQUESTED',
  })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'VALIDATION_FAILED; INVALID_SHOP_TEXT; INVALID_SHOP_NAME',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'NO_APPLICATION' })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description: 'APPLICATION_LOCKED: sent, or reviewed',
  })
  update(
    @CurrentUser() user: SessionUser,
    @Body() dto: UpdateShopApplicationDto,
    @Headers('accept-language') acceptLanguage?: string,
  ): Promise<ShopApplicationDto> {
    return this.applications.update(user, dto, acceptLanguage);
  }

  @Post('reopen')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({
    type: ShopApplicationDto,
    description: '« Modifier ma demande » after a refusal: DRAFT again, the reason kept, the history journaled (story 03-04)',
  })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'NO_APPLICATION' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'NOT_REFUSED: only a refused application is reopened' })
  reopen(@CurrentUser() user: SessionUser): Promise<ShopApplicationDto> {
    return this.applications.reopen(user);
  }

  @Post('submit')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({
    type: ShopApplicationDto,
    description: 'Sent: PENDING until an admin reviews it',
  })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description:
      'VALIDATION_FAILED; APPLICATION_INCOMPLETE (details name each missing field); INVALID_PHONE (Cameroon only)',
  })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: 'EMAIL_NOT_CONFIRMED' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'NO_APPLICATION' })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description:
      'APPLICATION_LOCKED: already sent, or reviewed; PHONE_NOT_VERIFIED: verify the number by WhatsApp code first; PHONE_IN_USE: an approved shop of another account has it',
  })
  submit(
    @CurrentUser() user: SessionUser,
    @Body() dto: SubmitShopApplicationDto,
  ): Promise<ShopApplicationDto> {
    return this.applications.submit(user, dto);
  }
}
