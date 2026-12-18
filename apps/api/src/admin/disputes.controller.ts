import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { DecideDisputeDto, OwnerDisputeCountDto, OwnerDisputeDto, OwnerDisputeListDto, OwnerDisputes } from '../disputes/public/index.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';

/**
 * « Litiges » of the guichet (story 09-05): the disputes reader and shop did not settle, one read in
 * full, and the owner's decision with a reason, journaled (`DISPUTE_DECIDED`). No money moves here.
 */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/disputes')
export class AdminDisputesController {
  constructor(private readonly disputes: OwnerDisputes) {}

  @Get()
  @ApiOkResponse({ type: OwnerDisputeListDto, description: 'The escalated disputes, oldest escalation first' })
  list(): Promise<OwnerDisputeListDto> {
    return this.disputes.list();
  }

  // Before `:id`, which would read « count » as an id.
  @Get('count')
  @ApiOkResponse({ type: OwnerDisputeCountDto, description: 'The escalated disputes, counted: the desk\'s « N litiges à trancher »' })
  count(): Promise<OwnerDisputeCountDto> {
    return this.disputes.count();
  }

  @Get(':id')
  @ApiOkResponse({ type: OwnerDisputeDto })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'DISPUTE_NOT_FOUND' })
  read(@Param('id') id: string): Promise<OwnerDisputeDto> {
    return this.disputes.read(id);
  }

  @Post(':id/decision')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: OwnerDisputeDto, description: 'DECIDED: the outcome for epic 08, journaled with the reason; both parties told' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: the reason not 10 to 500 characters, an unknown outcome or side; DISPUTE_DECISION_INVALID: a book outside the dispute, a book twice, an outcome and a side that do not go together' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'DISPUTE_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'DISPUTE_ALREADY_DECIDED; DISPUTE_NOT_ESCALATED: the parties are still settling it, or settled it; OWN_ORDER: the admin is the buyer or owns the shop' })
  decide(@Param('id') id: string, @Body() body: DecideDisputeDto, @CurrentUser() admin: SessionUser): Promise<OwnerDisputeDto> {
    return this.disputes.decide(admin.id, id, body);
  }
}
