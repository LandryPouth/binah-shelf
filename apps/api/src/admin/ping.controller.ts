import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  Roles,
  type SessionUser,
} from '../identity/public/index.js';

export class RolePingDto {
  @ApiProperty({ enum: ['READER', 'SELLER', 'ADMIN'], example: 'ADMIN' })
  role: SessionUser['role'];
}

/** Proves the admin gate until epic 10 brings the real desk. */
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin')
export class AdminPingController {
  @Get('ping')
  @ApiOkResponse({ type: RolePingDto })
  ping(@CurrentUser() user: SessionUser): RolePingDto {
    return { role: user.role };
  }
}
