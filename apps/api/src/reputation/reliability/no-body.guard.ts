import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../../common/errors/api-error.js';

/**
 * A read that takes nothing refuses a body sent with it, as an unknown field is refused: an id sent
 * there is never read. A guard rather than `@Body()`, which would put a required body in the OpenAPI
 * of a `GET`. It runs after the session and role guards: 401 and 403 come first.
 */
@Injectable()
export class NoBodyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { body } = context.switchToHttp().getRequest<{ body?: unknown }>();
    if (body && typeof body === 'object' && Object.keys(body).length > 0)
      throw new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'Certaines informations envoyées sont invalides.', []);
    return true;
  }
}
