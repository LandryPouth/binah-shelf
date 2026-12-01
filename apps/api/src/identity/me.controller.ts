import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Res, UseGuards } from '@nestjs/common';
import { CurrentSession, type JwtClaims } from '@nestjs/authentication';
import {
  ApiBadRequestResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { AccountService } from './account.service.js';
import { SESSION_ID_CLAIM } from './identity.config.js';
import { AccountDto, DeleteAccountDto, DeviceSessionDto, UpdateProfileDto } from './me.dto.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from './public/index.js';
import { SessionResponses } from './session-responses.js';

/** The session id of this request's access token, when it carries one (story 02-06). */
const sessionIdOf = (claims: JwtClaims | undefined): string | undefined => {
  const sid = claims?.[SESSION_ID_CLAIM];
  return typeof sid === 'string' ? sid : undefined;
};

/**
 * « Mon compte » (story 02-06). Every route is the signed-in reader's own: keyed on the
 * session, never on a user id from the request.
 */
@ApiTags('me')
@Controller('me')
@UseGuards(JwtAuthGuard)
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'UNAUTHENTICATED' })
export class MeController {
  constructor(
    private readonly account: AccountService,
    private readonly responses: SessionResponses,
  ) {}

  @Get()
  @ApiOkResponse({ type: AccountDto })
  me(@CurrentUser() user: SessionUser): Promise<AccountDto> {
    return this.account.profile(user.id);
  }

  @Patch()
  @ApiOkResponse({ type: AccountDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: an empty name or one over 80 characters' })
  rename(@CurrentUser() user: SessionUser, @Body() dto: UpdateProfileDto): Promise<AccountDto> {
    return this.account.rename(user.id, dto.name);
  }

  /** Anonymises the account and revokes every session; this browser's cookies are cleared. */
  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Account deleted, signed out everywhere' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: « SUPPRIMER » not typed' })
  async remove(
    @CurrentUser() user: SessionUser,
    @Body() _dto: DeleteAccountDto,
    @Res({ passthrough: true }) res: unknown,
  ): Promise<void> {
    await this.account.delete(user.id);
    this.responses.clear(res);
  }

  @Get('sessions')
  @ApiOkResponse({ type: DeviceSessionDto, isArray: true })
  sessions(@CurrentUser() user: SessionUser, @CurrentSession() claims: JwtClaims): Promise<DeviceSessionDto[]> {
    return this.account.devices(user.id, sessionIdOf(claims));
  }

  /** Signs that device out at once. This device too, when it is the one named: its cookies are cleared. */
  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'That device is signed out' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'SESSION_NOT_FOUND: not one of the reader’s live sessions' })
  async signOutDevice(
    @CurrentUser() user: SessionUser,
    @CurrentSession() claims: JwtClaims,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: unknown,
  ): Promise<void> {
    await this.account.signOutDevice(user.id, id);
    if (id === sessionIdOf(claims)) this.responses.clear(res);
  }

  /**
   * « Déconnecter les autres ». An access token from before story 02-06 does not name its
   * session: 401, and the browser's one refresh brings a token that does.
   */
  @Post('sessions/revoke-others')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Every other device is signed out' })
  async signOutOthers(@CurrentUser() user: SessionUser, @CurrentSession() claims: JwtClaims): Promise<void> {
    const sid = sessionIdOf(claims);
    if (!sid) throw new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Vous devez être connecté.');
    await this.account.signOutOthers(user.id, sid);
  }
}
