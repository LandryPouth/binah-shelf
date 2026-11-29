import { ApiProperty } from '@nestjs/swagger';
import type { UserRole } from './session-user.js';

/** The caller's own role, answered by the temporary admin and seller ping routes. */
export class RolePingDto {
  @ApiProperty({ enum: ['READER', 'SELLER', 'ADMIN'], example: 'ADMIN' })
  role: UserRole;
}
