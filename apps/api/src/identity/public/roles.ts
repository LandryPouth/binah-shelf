import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiForbiddenResponse, ApiNotFoundResponse, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { AuthenticationGuard } from '@nestjs/authentication';
import { ApiError, ApiErrorDto } from '../../common/errors/api-error.js';
import { secondFactorValidUntil, sessionFactsOf } from '../session-facts.js';
import type { SessionUser, UserRole } from './session-user.js';

/** Metadata key of `@Roles(...)`, read by `RolesGuard` and the coverage test. */
export const ROLES_KEY = 'binah:roles';

/**
 * Who may call a route or a controller (rule C3). It signs the caller in first, then
 * checks the role, so a route can never carry the role check without the sign-in:
 * signed out, 401 `UNAUTHENTICATED`; signed in without the role, 403 `FORBIDDEN`.
 * `@Roles('ADMIN')` alone is the guichet (story 10-07): 404 `NOT_FOUND` to anyone but a
 * confirmed ADMIN, signed out included, then 403 `SECOND_FACTOR_REQUIRED` without the
 * session's second factor (`ADMIN_GUARDS`).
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
  if (isAdminOnly(roles))
    return (target: object, key?: string | symbol, descriptor?: PropertyDescriptor) => {
      // The routes that prove the factor never answer its 403 (review 4, P3): their OpenAPI says so.
      // `@SecondFactorExempt()` sits under `@Roles('ADMIN')`, so it is already set when this runs.
      const exempt = Reflect.getMetadata(SECOND_FACTOR_EXEMPT_KEY, descriptor?.value ?? target) === true;
      applyDecorators(
        SetMetadata(ROLES_KEY, roles),
        UseGuards(...ADMIN_GUARDS),
        ApiNotFoundResponse({ type: ApiErrorDto, description: 'NOT_FOUND: not a confirmed ADMIN, signed out included (story 10-07)' }),
        ...(exempt ? [] : [ApiForbiddenResponse({ type: ApiErrorDto, description: 'SECOND_FACTOR_REQUIRED' })]),
      )(target as never, key as never, descriptor as never);
    };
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
    // The guichet hides itself (story 10-07): to anyone but a confirmed ADMIN, an admin-only
    // route is a route that does not exist.
    if (required && isAdminOnly(required) && !(user?.role === 'ADMIN' && user.emailVerified)) throw new NotFoundException();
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

/**
 * `@Roles('ADMIN')` and nothing else: the guichet's routes (story 10-07). `@Roles('ADMIN', 'ADMIN')`
 * is the same route, so it is hidden and asks the second factor too (review 1).
 */
export const isAdminOnly = (roles: readonly UserRole[]): boolean => roles.length > 0 && roles.every((role) => role === 'ADMIN');

/**
 * Sign-in for the guichet (story 10-07): signed out, a bad or expired token, or a signed-out
 * session answer the 404 of a route that does not exist, never a 401 that would say it does.
 * The web refreshes its access cookie once on a 404 from `/v1/admin` before believing it.
 */
@Injectable()
export class HiddenAuthenticationGuard extends AuthenticationGuard {
  override async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      return await super.canActivate(context);
    } catch (error) {
      if (error instanceof HttpException && [HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN].includes(error.getStatus())) {
        const response = context.switchToHttp().getResponse<{ removeHeader?: (name: string) => void }>();
        response.removeHeader?.('WWW-Authenticate');
        throw new NotFoundException();
      }
      throw error;
    }
  }
}

/** Metadata key of `@SecondFactorExempt()`. Internal to `identity`: not exported from `public`. */
export const SECOND_FACTOR_EXEMPT_KEY = 'binah:second-factor-exempt';

/** The routes an ADMIN uses to prove the second factor: the only admin-only routes open without it. */
export const SecondFactorExempt = () => SetMetadata(SECOND_FACTOR_EXEMPT_KEY, true);

/**
 * An admin-only route needs this session's second factor, proven less than 12 hours ago
 * (story 10-07); without it, 403 `SECOND_FACTOR_REQUIRED`: the caller is a confirmed ADMIN,
 * the guichet is no secret to them. Runs after `RolesGuard`.
 */
@Injectable()
export class SecondFactorGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (this.reflector.getAllAndOverride<boolean | undefined>(SECOND_FACTOR_EXEMPT_KEY, [context.getHandler(), context.getClass()]))
      return true;
    const user = context.switchToHttp().getRequest<{ user?: SessionUser | null }>().user;
    if (!secondFactorValidUntil(sessionFactsOf(user)))
      throw new ApiError(HttpStatus.FORBIDDEN, 'SECOND_FACTOR_REQUIRED', 'Saisissez le code de votre application d’authentification.');
    return true;
  }
}

/**
 * The guards `@Roles('ADMIN')` alone applies, in order: hidden sign-in, role (404 for anyone
 * else), second factor. Routes open to other roles too keep `ROLE_GUARDS`.
 */
export const ADMIN_GUARDS = [HiddenAuthenticationGuard, RolesGuard, SecondFactorGuard] as const;
