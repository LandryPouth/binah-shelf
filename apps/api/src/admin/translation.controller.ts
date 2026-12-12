import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { shopContacts } from '../shops/public/index.js';
import { TranslationDesk, type TranslationOverview } from '../translation/public/index.js';
import { PutTranslationSwitchDto, TranslationOverviewDto } from './translation.dto.js';

const STORE = 'store:';

/**
 * « Traduction » of the admin desk (story 12-05, R8): the owner's switch, the month's and the
 * day's billed characters against the budgets, today's top shops by name, the circuit.
 */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/translation')
export class TranslationController {
  constructor(
    private readonly desk: TranslationDesk,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @ApiOkResponse({ type: TranslationOverviewDto })
  async overview(): Promise<TranslationOverviewDto> {
    return this.present(await this.desk.overview());
  }

  @Put()
  @ApiOkResponse({ type: TranslationOverviewDto, description: 'The switch set, journaled with the reason (nothing journaled when already in that state)' })
  async put(@Body() body: PutTranslationSwitchDto, @CurrentUser() admin: SessionUser): Promise<TranslationOverviewDto> {
    await this.desk.setEnabled(admin.id, body.enabled, body.reason);
    return this.present(await this.desk.overview());
  }

  private async present(overview: TranslationOverview): Promise<TranslationOverviewDto> {
    const ids = overview.topAuthorsToday.map((a) => a.authorKey.slice(STORE.length));
    const shops = await shopContacts(this.prisma, ids);
    return {
      configured: overview.configured,
      enabled: overview.enabled,
      changedAt: overview.changedAt?.toISOString() ?? null,
      monthBilledCharacters: overview.monthBilledCharacters,
      monthlyBudget: overview.budget.monthlyCharacters,
      todayBilledCharacters: overview.todayBilledCharacters,
      dailyBudget: overview.budget.appDailyCharacters,
      shopDailyBudget: overview.budget.authorDailyCharacters,
      // A shop since deleted drops out of the list rather than showing an id.
      topShopsToday: overview.topAuthorsToday.flatMap((a) => {
        const shop = shops.get(a.authorKey.slice(STORE.length));
        return shop ? [{ shopName: shop.name, billedCharacters: a.billedCharacters }] : [];
      }),
      circuit: overview.circuit.open
        ? { open: true, reason: overview.circuit.reason, until: overview.circuit.until.toISOString() }
        : { open: false, reason: null, until: null },
    };
  }
}
