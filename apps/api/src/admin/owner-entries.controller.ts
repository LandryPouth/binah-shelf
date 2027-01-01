import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { SYSTEM_ACTOR_ID } from '../audit/public/index.js';
import { ApiError, ApiErrorDto } from '../common/errors/api-error.js';
import { accountAuthors, CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { daysBetween, OwnerEntries } from '../payments/public/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { actorOf, cursorOf, readCursor } from './journal.presenter.js';
import { CreateOwnerEntryDto, EXPECTED_DAYS_MAX, ExpectedFeeDto, ExpectedFeeQueryDto, OwnerEntriesDto, OwnerEntriesQueryDto, OwnerEntryPreviewDto, OwnerEntryPreviewQueryDto, UndoOwnerEntryDto } from './owner-entries.dto.js';

const invalid = (field: string, rule: string) => new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Certaines informations envoyées sont invalides.', [{ field, rules: [rule] }]);
const CONFLICT = HttpStatus.CONFLICT;
const idTaken = () => new ApiError(CONFLICT, 'ENTRY_ID_TAKEN', 'Une autre ligne porte déjà cet identifiant : rien n’a été enregistré.');

/** Both days named, `from` first, 92 at most, so every recorded fee can be compared: else refused. */
function period(from: string, to: string): { from: string; to: string } {
  if (from > to) throw invalid('to', 'periodOrder');
  if (daysBetween(from, to) > EXPECTED_DAYS_MAX) throw invalid('to', 'periodMax');
  return { from, to };
}

/**
 * « Frais et retraits » of the admin desk (story 08-16): what MMGate took and what the owner withdrew,
 * written in our ledger. Nothing here calls the provider or moves money. Every amount the page shows
 * comes from these routes.
 */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/money')
export class AdminOwnerEntriesController {
  constructor(
    private readonly entries: OwnerEntries,
    private readonly prisma: PrismaService,
  ) {}

  @Get('entries')
  @ApiOkResponse({ type: OwnerEntriesDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: a cursor this route did not write' })
  list(@Query() { after }: OwnerEntriesQueryDto, @CurrentUser() admin: SessionUser): Promise<OwnerEntriesDto> {
    const before = after === undefined ? undefined : readCursor(after);
    if (before === null) throw invalid('after', 'cursor');
    return this.present(admin.id, before);
  }

  @Get('entries/preview')
  @ApiOkResponse({ type: OwnerEntryPreviewDto, description: 'What recording would do; nothing is written' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED' })
  preview(@Query() { kind, amountXaf, from, to }: OwnerEntryPreviewQueryDto): Promise<OwnerEntryPreviewDto> {
    return this.entries.preview(kind, amountXaf, from && to ? period(from, to) : null);
  }

  @Get('expected-fee')
  @ApiOkResponse({ type: ExpectedFeeDto })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: a day missing or wrong, the days backwards, or more than 92' })
  expectedFee(@Query() query: ExpectedFeeQueryDto): Promise<ExpectedFeeDto> {
    return this.entries.expectedFee(period(query.from, query.to));
  }

  @Post('entries')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: OwnerEntriesDto, description: 'Recorded, booked and journaled; or already, when the same id and content were: nothing is written then' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED' })
  @ApiConflictResponse({
    type: ApiErrorDto,
    description:
      'ENTRY_ID_TAKEN: the id holds another content; SAME_ENTRY_RECENTLY (`details.amountXaf`): the same kind and amount within 24 h, send again with `confirmed`; PERIOD_OVERLAP; PERIOD_NOT_OVER; ABOVE_YOUR_SHARE or ABOVE_CASH (`details.amountXaf`: the most possible). Nothing written',
  })
  async record(@Body() body: CreateOwnerEntryDto, @CurrentUser() admin: SessionUser): Promise<OwnerEntriesDto> {
    const { id, kind, amountXaf, reason, confirmed, periodFrom, periodTo } = body;
    if (kind === 'WITHDRAWAL' && (periodFrom !== undefined || periodTo !== undefined)) throw invalid('periodFrom', 'forbidden');
    const result = await this.entries.record(admin.id, { id, kind, amountXaf, reason, confirmed: confirmed === true, period: kind === 'FEE' ? period(periodFrom!, periodTo!) : null });
    switch (result.outcome) {
      case 'recorded':
      case 'already':
        return this.present(admin.id);
      case 'idTaken':
        throw idTaken();
      case 'sameRecently':
        throw new ApiError(CONFLICT, 'SAME_ENTRY_RECENTLY', 'Le même montant vient d’être enregistré : confirmez qu’il s’agit d’une autre opération.', { amountXaf });
      case 'periodNotOver':
        throw new ApiError(CONFLICT, 'PERIOD_NOT_OVER', 'Choisissez des jours terminés : hier au plus tard.');
      case 'periodOverlap':
        throw new ApiError(CONFLICT, 'PERIOD_OVERLAP', 'Des frais sont déjà enregistrés pour une partie de ces jours.');
      case 'refused': {
        const most = { amountXaf: result.refusal.amountXaf };
        if (result.refusal.code === 'ABOVE_CASH') throw new ApiError(CONFLICT, 'ABOVE_CASH', 'C’est plus que ce qu’il y a chez MMGate d’après notre grand livre.', most);
        throw new ApiError(CONFLICT, 'ABOVE_YOUR_SHARE', 'C’est plus que ce qui est à vous.', most);
      }
    }
  }

  @Post('entries/:id/undo')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: OwnerEntriesDto, description: 'A new row undoes this one, its reverse entry booked and journaled' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'ENTRY_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'ENTRY_ALREADY_UNDONE; ENTRY_NOT_UNDOABLE: the row undoes another; ENTRY_ID_TAKEN. Nothing written' })
  async undo(@Param('id', ParseUUIDPipe) entryId: string, @Body() body: UndoOwnerEntryDto, @CurrentUser() admin: SessionUser): Promise<OwnerEntriesDto> {
    const outcome = await this.entries.undo(admin.id, entryId.toLowerCase(), body);
    switch (outcome) {
      case 'recorded':
      case 'already':
        return this.present(admin.id);
      case 'idTaken':
        throw idTaken();
      case 'notFound':
        throw new ApiError(HttpStatus.NOT_FOUND, 'ENTRY_NOT_FOUND', 'Cette ligne n’existe pas.');
      case 'alreadyUndone':
        throw new ApiError(CONFLICT, 'ENTRY_ALREADY_UNDONE', 'Cette ligne est déjà annulée.');
      case 'notUndoable':
        throw new ApiError(CONFLICT, 'ENTRY_NOT_UNDOABLE', 'Une annulation ne s’annule pas : saisissez à nouveau la bonne ligne.');
    }
  }

  private async present(viewerId: string, before?: { createdAt: Date; id: string }): Promise<OwnerEntriesDto> {
    const { rows, next, ...figures } = await this.entries.list(before);
    const accounts = await accountAuthors(
      this.prisma,
      rows.map((row) => row.createdById),
    );
    const names = { viewerId, systemId: SYSTEM_ACTOR_ID, accounts };
    return {
      ...figures,
      items: rows.map(({ createdById, createdAt, reversesAt, undoneAt, ...row }) => ({
        ...row,
        actor: actorOf(createdById, names),
        createdAt: createdAt.toISOString(),
        reversesAt: reversesAt?.toISOString() ?? null,
        undoneAt: undoneAt?.toISOString() ?? null,
      })),
      nextCursor: next && cursorOf(next),
    };
  }
}
