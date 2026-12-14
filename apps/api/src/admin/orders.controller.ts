import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiBadRequestResponse, ApiConflictResponse, ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/errors/api-error.js';
import { CurrentUser, Roles, type SessionUser } from '../identity/public/index.js';
import { OwnerHandover, OwnerHandoverDto, OwnerOrderDto } from '../orders/public/index.js';

/**
 * The owner's way out when no code works (story 09-03): one order read by its ref, and its handover
 * confirmed by hand with a reason, journaled (`ORDER_HANDED_OVER_BY_ADMIN`). The code is never shown here.
 */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/orders')
@ApiForbiddenResponse({ type: ApiErrorDto, description: 'FORBIDDEN: not an admin' })
export class AdminOrdersController {
  constructor(private readonly handovers: OwnerHandover) {}

  @Get(':ref')
  @ApiOkResponse({ type: OwnerOrderDto })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'ORDER_NOT_FOUND' })
  read(@Param('ref') ref: string): Promise<OwnerOrderDto> {
    return this.handovers.read(ref.toUpperCase());
  }

  @Post(':ref/handover')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: OwnerOrderDto, description: 'HANDED_OVER by the owner: « Remise confirmée par Binah Shelf » on both order pages; journaled with the reason' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'VALIDATION_FAILED: no reason, or not 10 to 300 characters' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'ORDER_NOT_FOUND' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'ORDER_NOT_READY: not « Colis prêt » yet; ORDER_ALREADY_HANDED_OVER' })
  confirm(@Param('ref') ref: string, @Body() { reason }: OwnerHandoverDto, @CurrentUser() admin: SessionUser): Promise<OwnerOrderDto> {
    return this.handovers.confirm(admin.id, ref.toUpperCase(), reason);
  }
}
