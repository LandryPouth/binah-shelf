import { HttpException, HttpStatus } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { ApiErrorCode } from './error-codes.js';

/** The one error shape of the API: `{ error: { code, message, details?, requestId } }`. */
export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId: string;
  };
}

export class ApiErrorDetailDto {
  @ApiProperty({
    example: 'VALIDATION_FAILED',
    description: 'Stable machine-readable code',
  })
  code: string;
  @ApiProperty({
    example: 'Certaines informations envoyées sont invalides.',
    description: 'User-safe message in French, for logs and API clients; the web renders `code` (and `details`) in the reader language',
  })
  message: string;
  @ApiPropertyOptional({
    description: 'Extra data for the code, e.g. the invalid fields',
  })
  details?: unknown;
  @ApiProperty({
    example: '7f1c…',
    description: 'Same value as the `x-request-id` response header',
  })
  requestId: string;
}

export class ApiErrorDto {
  @ApiProperty({ type: ApiErrorDetailDto }) error: ApiErrorDetailDto;
}

/**
 * An error the code raises on purpose, with its code and French message:
 * `throw new ApiError(HttpStatus.CONFLICT, 'LAST_COPY_TAKEN', 'Ce livre vient d’être réservé.')`.
 */
export class ApiError extends HttpException {
  constructor(
    status: HttpStatus,
    /** A listed code only: one passed through a variable or a helper is still checked by tsc. */
    readonly code: ApiErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super({ code, message, details }, status);
  }
}

const DEFAULTS: Record<number, { code: string; message: string }> = {
  400: { code: 'BAD_REQUEST', message: 'La requête est invalide.' },
  401: { code: 'UNAUTHENTICATED', message: 'Vous devez être connecté.' },
  403: {
    code: 'FORBIDDEN',
    message: 'Vous n’avez pas accès à cette ressource.',
  },
  404: { code: 'NOT_FOUND', message: 'Ressource introuvable.' },
  405: {
    code: 'METHOD_NOT_ALLOWED',
    message: 'Cette méthode n’est pas autorisée.',
  },
  409: {
    code: 'CONFLICT',
    message: 'Cette action entre en conflit avec l’état actuel.',
  },
  413: {
    code: 'PAYLOAD_TOO_LARGE',
    message: 'La requête est trop volumineuse.',
  },
  415: {
    code: 'UNSUPPORTED_MEDIA_TYPE',
    message: 'Ce format n’est pas accepté.',
  },
  422: {
    code: 'UNPROCESSABLE',
    message: 'La requête ne peut pas être traitée.',
  },
  429: {
    code: 'RATE_LIMITED',
    message: 'Trop de requêtes : réessayez dans un instant.',
  },
  503: {
    code: 'SERVICE_UNAVAILABLE',
    message: 'Le service est momentanément indisponible.',
  },
};

const INTERNAL = {
  code: 'INTERNAL',
  message: 'Une erreur inattendue est survenue. Réessayez plus tard.',
};

/**
 * Turns anything thrown into a status and the error fields (without the request id).
 * Only `ApiError` keeps its own message; any other exception gets the French default
 * of its status, so an internal or English message never reaches a user.
 */
export function toApiError(exception: unknown): {
  status: number;
  code: string;
  message: string;
  details?: unknown;
} {
  if (exception instanceof ApiError) {
    const status = exception.getStatus();
    return {
      status,
      code: exception.code,
      message: exception.message,
      ...(exception.details === undefined
        ? {}
        : { details: exception.details }),
    };
  }
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const known =
      DEFAULTS[status] ??
      (status >= 500
        ? INTERNAL
        : {
            code: `HTTP_${status}`,
            message: 'La requête ne peut pas aboutir.',
          });
    return { status, ...known };
  }
  return { status: HttpStatus.INTERNAL_SERVER_ERROR, ...INTERNAL };
}
