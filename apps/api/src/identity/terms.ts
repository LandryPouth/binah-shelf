import { HttpStatus, SetMetadata } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';

/**
 * The version of the terms an account must have accepted (story 13-03). A copy of
 * `packages/shared/src/terms.ts`, which the API's build cannot load at run time; `terms.spec.ts`
 * holds them equal.
 */
export const TERMS_VERSION = '1';

export const termsAccepted = (user: { termsVersion: string | null }): boolean => user.termsVersion === TERMS_VERSION;

export const ALLOW_WITHOUT_TERMS_KEY = 'binah:allow-without-terms';

/**
 * Opens a signed-in route to an account that has not accepted the current terms. Every other
 * route that signs someone in answers it 403 `TERMS_NOT_ACCEPTED` (`AccessTokenCookieProvider`).
 * On a handler only, never a controller; `terms.spec.ts` lists the handlers that carry it.
 */
export const AllowWithoutTerms = () => SetMetadata(ALLOW_WITHOUT_TERMS_KEY, true);

export const termsNotAccepted = () =>
  new ApiError(HttpStatus.FORBIDDEN, 'TERMS_NOT_ACCEPTED', 'Acceptez les conditions d’utilisation pour continuer.');

export const termsRequired = () =>
  new ApiError(HttpStatus.BAD_REQUEST, 'TERMS_REQUIRED', 'Cochez la case pour accepter les conditions d’utilisation.');
