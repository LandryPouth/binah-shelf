import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiNoContentResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from '../identity/public/index.js';
import { GiveNotificationConsentDto, MyNotificationsDto, NoNotificationFieldsDto, SetNotificationKindDto } from './preferences.dto.js';
import { NotificationPreferences } from './preferences.service.js';

/**
 * « Ce qu'on vous envoie » (story 11-03). Every route is the signed-in reader's own: keyed on the
 * session (`@CurrentUser`), never on a user id from the request, which the pipe refuses.
 */
@ApiTags('notifications')
@Controller('me/notifications')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
@ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED' })
export class NotificationPreferencesController {
  constructor(private readonly preferences: NotificationPreferences) {}

  @Get()
  @ApiOkResponse({ type: MyNotificationsDto })
  get(@CurrentUser() user: SessionUser, @Query() _query: NoNotificationFieldsDto): Promise<MyNotificationsDto> {
    return this.preferences.of(user.id);
  }

  @Put()
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: MyNotificationsDto })
  async set(@CurrentUser() user: SessionUser, @Body() body: SetNotificationKindDto): Promise<MyNotificationsDto> {
    await this.preferences.set(user.id, body.kind, body.enabled);
    return this.preferences.of(user.id);
  }

  @Post('consent')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: MyNotificationsDto, description: 'Yes said for the verified number: the four kinds are on' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'PHONE_NOT_VERIFIED: no number verified within 30 days; PHONE_CHANGED: not the number the page showed (verifiedAt)' })
  async consent(@CurrentUser() user: SessionUser, @Body() body: GiveNotificationConsentDto): Promise<MyNotificationsDto> {
    await this.preferences.consent(user.id, body.verifiedAt);
    return this.preferences.of(user.id);
  }

  @Delete('consent')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Nothing is sent any more' })
  async withdraw(@CurrentUser() user: SessionUser, @Query() _query: NoNotificationFieldsDto): Promise<void> {
    await this.preferences.withdraw(user.id);
  }
}
