import {
  HttpStatus,
  ValidationPipe,
  type ValidationError,
} from '@nestjs/common';
import { ApiError } from './api-error.js';

export interface InvalidField {
  field: string;
  rules: string[];
}

/** Flattens class-validator errors to `{ field: 'address.city', rules: ['isNotEmpty'] }`, without the values sent. */
export function invalidFields(
  errors: ValidationError[],
  parent = '',
): InvalidField[] {
  return errors.flatMap((e) => {
    const field = parent ? `${parent}.${e.property}` : e.property;
    const own = e.constraints
      ? [{ field, rules: Object.keys(e.constraints) }]
      : [];
    return [...own, ...invalidFields(e.children ?? [], field)];
  });
}

/** Unknown fields are refused, known ones converted to their DTO types; errors use the API shape. */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors: ValidationError[]) =>
      new ApiError(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_FAILED',
        'Certaines informations envoyées sont invalides.',
        invalidFields(errors),
      ),
  });
}
