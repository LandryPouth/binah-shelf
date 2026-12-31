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
 * @Roles('SELLER', 'ADMIN') // signs in, then 403 without the role
 * @Roles('ADMIN') // the guichet: 404 to anyone else, then 403 SECOND_FACTOR_REQUIRED (story 10-07)
 * @Controller('admin/shops')
 * ```
 */
export {
  AuthenticationGuard as JwtAuthGuard,
  CurrentUser,
} from '@nestjs/authentication';
export type { SessionUser, UserRole } from './session-user.js';
// `@Roles('ADMIN')` alone (story 10-07): its guards, and the exemption key the coverage test reads (the decorator stays internal).
export { ADMIN_GUARDS, isAdminOnly, Roles, RolesGuard, ROLE_GUARDS, ROLES_KEY, SECOND_FACTOR_EXEMPT_KEY } from './roles.js';
export { RolePingDto } from './role-ping.dto.js';
// The mark of a route open before the terms are accepted (story 13-03), for the test that lists them; the decorator stays internal.
export { ALLOW_WITHOUT_TERMS_KEY } from '../terms.js';
// The version a sign-up sends, for the tests of other modules that register accounts.
export { TERMS_VERSION } from '../terms.js';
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
