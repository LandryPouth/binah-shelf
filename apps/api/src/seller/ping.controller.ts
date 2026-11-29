import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { RolePingDto } from '../admin/ping.controller.js';
import {
  CurrentUser,
  Roles,
  type SessionUser,
} from '../identity/public/index.js';

/** Proves the seller gate until epic 03 brings the real seller space. Admins pass too. */
@ApiTags('seller')
@Roles('SELLER', 'ADMIN')
@Controller('seller')
export class SellerPingController {
  @Get('ping')
  @ApiOkResponse({ type: RolePingDto })
  ping(@CurrentUser() user: SessionUser): RolePingDto {
    return { role: user.role };
  }
}
