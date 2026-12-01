import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiForbiddenResponse, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { AuthenticationGuard } from '@nestjs/authentication';
import { ApiError, ApiErrorDto } from '../../common/errors/api-error.js';
import type { SessionUser, UserRole } from './session-user.js';

/** Metadata key of `@Roles(...)`, read by `RolesGuard` and the coverage test. */
export const ROLES_KEY = 'binah:roles';

/**
 * Who may call a route or a controller (rule C3). It signs the caller in first, then
 * checks the role, so a route can never carry the role check without the sign-in:
 * signed out, 401 `UNAUTHENTICATED`; signed in without the role, 403 `FORBIDDEN`.
 *
 * ```ts
 * @Roles('SELLER', 'ADMIN')
 * @Controller('seller/orders')
 * ```
 *
 * An ADMIN account whose email is not confirmed is refused like a reader (story 02-04).
 *
 * The role comes from the account read on this request (`AccessTokenCookieProvider`
 * loads the user from the database on every guarded call), never from the token: a
 * demotion bites on the next request.
 */
export function Roles(...roles: [UserRole, ...UserRole[]]) {
  return applyDecorators(
    SetMetadata(ROLES_KEY, roles),
    UseGuards(...ROLE_GUARDS),
    ApiUnauthorizedResponse({
      type: ApiErrorDto,
      description: 'UNAUTHENTICATED',
    }),
    ApiForbiddenResponse({ type: ApiErrorDto, description: 'FORBIDDEN' }),
  );
}

/**
 * Closed by default: a route reaching this guard with no `@Roles(...)` is a wiring
 * mistake, and answers 403 rather than opening.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<UserRole[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    const user = context
      .switchToHttp()
      .getRequest<{ user?: SessionUser | null }>().user;
    if (
      !required?.length ||
      !user ||
      !required.includes(user.role) ||
      // ADMIN power needs a proven address (story 02-04): an account signed up first
      // with the operator's email and promoted by mistake opens nothing.
      (user.role === 'ADMIN' && !user.emailVerified)
    )
      throw new ApiError(
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
        'Vous n’avez pas accès à cette ressource.',
      );
    return true;
  }
}

/**
 * The guards `@Roles(...)` applies, in order: sign-in, then role. Exported so the
 * coverage test can check a privileged route carries both without importing the
 * authentication library outside `identity` (dependency rule).
 */
export const ROLE_GUARDS = [AuthenticationGuard, RolesGuard] as const;
