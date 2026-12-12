/**
 * What other API modules may use from `identity` (docs/architecture.md, boundaries of
 * epic 02): the guards, the decorator, the user type, `RoleGrantsModule` / `RoleGrants` (the
 * role changes another module may ask for, story 03-01), the registry where a module says what
 * it removes when an account is deleted, the read that holds a live account while a module
 * writes a row for it, and the names of the authors a module shows (story 05-03). Everything else is internal.
 *
 * ```ts
 * @UseGuards(JwtAuthGuard)
 * @Get('cart')
 * cart(@CurrentUser() user: SessionUser) {}
 *
 * @Roles('ADMIN') // signs in, then 403 without the role
 * @Controller('admin/shops')
 * ```
 */
export {
  AuthenticationGuard as JwtAuthGuard,
  CurrentUser,
} from '@nestjs/authentication';
export type { SessionUser, UserRole } from './session-user.js';
export { Roles, RolesGuard, ROLE_GUARDS, ROLES_KEY } from './roles.js';
export { RolePingDto } from './role-ping.dto.js';
export {
  type AccountDeletionHook,
  AccountDeletionHooks,
  AccountDeletionHooksModule,
} from './account-deletion-hooks.js';
export { lockActiveAccount } from './active-account.js';
export { type AccountAuthor, accountAuthors } from './account-authors.js';
export { RoleGrants, ROLE_RANK, type RoleChange } from './role-grants.js';
export { RoleGrantsModule } from './role-grants.module.js';
// The site language of an `Accept-Language` (story 12-01), for a module that records the language a user wrote in (story 12-04).
export { localeOfAcceptLanguage, type UserLocale } from '../locale.js';
