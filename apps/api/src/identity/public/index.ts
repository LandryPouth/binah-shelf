/**
 * What other API modules may use from `identity` (docs/architecture.md, boundaries of
 * epic 02): the guard, the decorator and the user type. Everything else is internal.
 *
 * ```ts
 * @UseGuards(JwtAuthGuard)
 * @Get('cart')
 * cart(@CurrentUser() user: SessionUser) {}
 * ```
 */
export {
  AuthenticationGuard as JwtAuthGuard,
  CurrentUser,
} from '@nestjs/authentication';
export type { SessionUser, UserRole } from './session-user.js';
