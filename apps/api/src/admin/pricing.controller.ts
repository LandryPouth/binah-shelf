import { Body, Controller, Get, HttpStatus, Put } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { SYSTEM_ACTOR_ID } from '../audit/public/index.js';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { accountAuthors, CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { PricingSettings } from '../pricing/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { actorOf } from './journal.presenter.js';
import { PricingSettingsDto, PutPricingDto } from './pricing.dto.js';

/**
 * « Réglages » of the admin desk (story 08-12): the commission, the provider's fee and the reader's
 * share of « Frais de service ». A change applies to the orders placed from then on only.
 */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/settings/pricing')
export class AdminPricingController {
  constructor(
    private readonly settings: PricingSettings,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @ApiOkResponse({ type: PricingSettingsDto })
  read(@CurrentUser() admin: SessionUser): Promise<PricingSettingsDto> {
    return this.present(admin.id);
  }

  @Put()
  @ApiOkResponse({ type: PricingSettingsDto, description: 'Saved and journaled (`PRICING_CHANGED`) with the reason' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: a rate out of its bounds or off its step, or a reason not of 10 to 300 characters' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'PRICING_STALE: the rates changed since `basedOnId` was read (`details`: as the GET, the rates of now); PRICING_UNCHANGED: these are the current rates. Nothing written' })
  async put(@Body() body: PutPricingDto, @CurrentUser() admin: SessionUser): Promise<PricingSettingsDto> {
    const outcome = await this.settings.change(admin.id, body);
    if (outcome === 'stale') throw new ApiError(HttpStatus.CONFLICT, 'PRICING_STALE', 'Les taux viennent de changer : vérifiez ceux de maintenant avant d’enregistrer.', await this.present(admin.id));
    if (outcome === 'unchanged') throw new ApiError(HttpStatus.CONFLICT, 'PRICING_UNCHANGED', 'Ces taux sont déjà ceux d’aujourd’hui.');
    return this.present(admin.id);
  }

  private async present(viewerId: string): Promise<PricingSettingsDto> {
    const { current, example, history } = await this.settings.read();
    const accounts = await accountAuthors(
      this.prisma,
      history.map((change) => change.createdById),
    );
    const names = { viewerId, systemId: SYSTEM_ACTOR_ID, accounts };
    return {
      id: current.id,
      source: current.id === null ? 'DEFAULT' : 'SETTING',
      changedAt: current.createdAt?.toISOString() ?? null,
      commissionRateBps: current.commissionRateBps,
      providerFeeBps: current.providerFeeBps,
      buyerShareBps: current.buyerShareBps,
      example,
      history: history.map((change) => ({
        id: change.id,
        commissionRateBps: change.commissionRateBps,
        providerFeeBps: change.providerFeeBps,
        buyerShareBps: change.buyerShareBps,
        reason: change.reason,
        actor: actorOf(change.createdById, names),
        createdAt: change.createdAt.toISOString(),
      })),
    };
  }
}
