import { Body, Controller, Delete, Get, Headers, HttpCode, HttpStatus, Param, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import { CurrentSession, type JwtClaims } from '@nestjs/authentication';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { clientIp } from '../common/client-ip.js';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { AccountService } from './account.service.js';
import { sessionIdOf } from './identity.config.js';
import { localeOfAcceptLanguage } from './locale.js';
import { AcceptTermsDto } from './auth.dto.js';
import { AccountDto, DeleteAccountDto, DeviceSessionDto, UpdateProfileDto } from './me.dto.js';
import { CurrentUser, JwtAuthGuard, type SessionUser } from './public/index.js';
import { SessionResponses } from './session-responses.js';
import { AllowWithoutTerms, checkAcceptance } from './terms.js';

/** An access token from before story 02-06 does not name its session: 401, the browser's one refresh brings one that does. */
const renewFirst = () => new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Vous devez être connecté.');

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

  /** Open before the terms are accepted: the step reads how the account proves who it is, to delete it. */
  @Get()
  @AllowWithoutTerms()
  @ApiOkResponse({ type: AccountDto })
  me(@CurrentUser() user: SessionUser): Promise<AccountDto> {
    return this.account.profile(user.id);
  }

  @Patch()
  @ApiOkResponse({ type: AccountDto })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'VALIDATION_FAILED: an empty name or one over 80 characters, a language other than fr or en, or neither sent',
  })
  update(@CurrentUser() user: SessionUser, @Body() dto: UpdateProfileDto): Promise<AccountDto> {
    return this.account.update(user.id, { name: dto.name, locale: dto.locale });
  }

  /**
   * Accepts the current terms (story 13-03), seller section included: the version written is the
   * server's, the one sent only says which was shown. Open before acceptance.
   */
  @Post('terms')
  @AllowWithoutTerms()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'The current terms are recorded as accepted' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'TERMS_REQUIRED (the box not ticked), or VALIDATION_FAILED' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'TERMS_VERSION_CHANGED: another version than the current one was shown' })
  async acceptTerms(@CurrentUser() user: SessionUser, @Body() dto: AcceptTermsDto): Promise<void> {
    checkAcceptance(dto);
    await this.account.acceptTerms(user.id);
  }

  /**
   * Anonymises the account and deletes every session; this browser's cookies are cleared.
   * The reader proves who they are first: the current password, or a Google or Facebook
   * sign-in of less than 10 minutes for an account without one. Open before the terms are
   * accepted (story 13-03): a reader who refuses them can still be erased (law 2024/017).
   */
  @Delete()
  @AllowWithoutTerms()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Account deleted, signed out everywhere' })
  @ApiBadRequestResponse({
    type: ApiErrorDto,
    description: 'INVALID_CREDENTIALS (wrong or missing current password), or VALIDATION_FAILED (neither « SUPPRIMER » nor « DELETE » typed)',
  })
  @ApiForbiddenResponse({ type: ApiErrorDto, description: 'REAUTH_REQUIRED: sign in with Google or Facebook again first' })
  async remove(
    @CurrentUser() user: SessionUser,
    @CurrentSession() claims: JwtClaims,
    @Body() dto: DeleteAccountDto,
    @Req() req: Parameters<typeof clientIp>[0],
    @Headers('accept-language') acceptLanguage: string | undefined,
    @Res({ passthrough: true }) res: unknown,
  ): Promise<void> {
    // An account without a language hears the page's (story 12-02, review round 2): the web sends
    // it in the body; a client that does not falls back on its Accept-Language.
    const requestLocale = dto.locale ?? localeOfAcceptLanguage(acceptLanguage);
    await this.account.delete(user, sessionIdOf(claims), dto.current, clientIp(req), requestLocale);
    this.responses.clear(res);
  }

  /** 401 for an access token that does not name its session: « cet appareil » could not be marked. */
  @Get('sessions')
  @ApiOkResponse({ type: DeviceSessionDto, isArray: true })
  sessions(@CurrentUser() user: SessionUser, @CurrentSession() claims: JwtClaims): Promise<DeviceSessionDto[]> {
    const sid = sessionIdOf(claims);
    if (!sid) throw renewFirst();
    return this.account.devices(user.id, sid);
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

  /** « Déconnecter les autres ». 401 for an access token that does not name its session. */
  @Post('sessions/revoke-others')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Every other device is signed out' })
  async signOutOthers(@CurrentUser() user: SessionUser, @CurrentSession() claims: JwtClaims): Promise<void> {
    const sid = sessionIdOf(claims);
    if (!sid) throw renewFirst();
    await this.account.signOutOthers(user.id, sid);
  }
}
