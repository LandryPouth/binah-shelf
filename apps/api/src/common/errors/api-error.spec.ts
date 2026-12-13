import {
  HttpException,
  BadRequestException,
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
  type ValidationError,
} from '@nestjs/common';
import { ApiError, toApiError } from './api-error.js';
import { invalidFields } from './validation.js';

describe('ApiError', () => {
  it('takes a listed code only, so tsc catches one passed through a variable (story 12-07, review 3)', () => {
    const helper = (code: string) =>
      // @ts-expect-error — a plain string is not an ApiErrorCode: list the code in error-codes.ts first.
      new ApiError(HttpStatus.BAD_REQUEST, code, 'x');
    expect(helper('NOT_A_LISTED_CODE').code).toBe('NOT_A_LISTED_CODE');
  });
});

describe('toApiError', () => {
  it('keeps the code, French message and details of an ApiError', () => {
    expect(
      toApiError(
        new ApiError(
          HttpStatus.CONFLICT,
          'LAST_COPY_TAKEN',
          'Ce livre vient d’être réservé.',
          { slug: 'x' },
        ),
      ),
    ).toEqual({
      status: 409,
      code: 'LAST_COPY_TAKEN',
      message: 'Ce livre vient d’être réservé.',
      details: { slug: 'x' },
    });
  });

  it('replaces the message of other HTTP exceptions by the French default of their status', () => {
    expect(toApiError(new NotFoundException('Book not found'))).toEqual({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Ressource introuvable.',
    });
    expect(
      toApiError(new BadRequestException('Unexpected token')),
    ).toMatchObject({ status: 400, code: 'BAD_REQUEST' });
    expect(
      toApiError(
        new ServiceUnavailableException({
          status: 'error',
          error: { database: 'ECONNREFUSED 10.0.0.1' },
        }),
      ),
    ).toEqual({
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Le service est momentanément indisponible.',
    });
  });

  it('a status without a French default gets a code derived from it, never another status code', () => {
    expect(toApiError(new HttpException('Gone away', 410))).toEqual({
      status: 410,
      code: 'HTTP_410',
      message: 'La requête ne peut pas aboutir.',
    });
  });

  it('turns anything else into INTERNAL without its message', () => {
    const result = toApiError(
      new Error('relation "Book" does not exist at /srv/app'),
    );
    expect(result).toEqual({
      status: 500,
      code: 'INTERNAL',
      message: 'Une erreur inattendue est survenue. Réessayez plus tard.',
    });
  });
});

describe('invalidFields', () => {
  it('flattens nested errors to field paths and rule names, without values', () => {
    const errors = [
      {
        property: 'extra',
        value: 'secret@x.cm',
        constraints: { whitelistValidation: 'property extra should not exist' },
        children: [],
      },
      {
        property: 'address',
        children: [
          {
            property: 'city',
            value: '',
            constraints: { isNotEmpty: 'city should not be empty' },
            children: [],
          },
        ],
      },
    ] as ValidationError[];
    expect(invalidFields(errors)).toEqual([
      { field: 'extra', rules: ['whitelistValidation'] },
      { field: 'address.city', rules: ['isNotEmpty'] },
    ]);
  });
});
