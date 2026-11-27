import {
  BadRequestException,
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
  type ValidationError,
} from '@nestjs/common';
import { ApiError, toApiError } from './api-error.js';
import { invalidFields } from './validation.js';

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
