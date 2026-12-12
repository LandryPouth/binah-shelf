import {
  HttpStatus,
  ValidationPipe,
  type ValidationError,
} from '@nestjs/common';
import { getMetadataStorage } from 'class-validator';
import { ApiError } from './api-error.js';

/** The bounds a refused rule was checking, for the web's sentence (« 500 caractères au plus »). */
export interface FieldLimits {
  min?: number;
  max?: number;
}

export interface InvalidField {
  field: string;
  rules: string[];
  /** Read from the DTO's decorators (story 12-02, R2), never from the value sent. */
  limits?: FieldLimits;
}

/** Where each rule keeps its bounds in its decorator's `constraints`. */
const BOUNDS: Record<string, (constraints: unknown[]) => FieldLimits> = {
  maxLength: ([max]) => ({ max: max as number }),
  minLength: ([min]) => ({ min: min as number }),
  length: ([min, max]) => ({ min: min as number, ...(max === undefined ? {} : { max: max as number }) }),
  charLength: ([min, max]) => ({ min: min as number, max: max as number }),
  max: ([max]) => ({ max: max as number }),
  min: ([min]) => ({ min: min as number }),
  arrayMaxSize: ([max]) => ({ max: max as number }),
  arrayMinSize: ([min]) => ({ min: min as number }),
  // A copy's description or reference (`ListingText` of listings/listing-rules): 1 to `max` visible characters.
  listingText: ([max]) => ({ min: 1, max: max as number }),
};

/** The bounds of `rules` on `property` of the object class-validator checked; none when it is unknown. */
function limitsOf(target: object | undefined, property: string, rules: string[]): FieldLimits | undefined {
  if (!target || !rules.some((rule) => rule in BOUNDS)) return undefined;
  const metadatas = getMetadataStorage()
    .getTargetValidationMetadatas(target.constructor, '', true, false)
    .filter((metadata) => metadata.propertyName === property);
  const limits: FieldLimits = {};
  for (const rule of rules) {
    const bounds = BOUNDS[rule];
    const metadata = bounds && metadatas.find((m) => (m.name ?? m.type) === rule && Array.isArray(m.constraints));
    if (metadata) Object.assign(limits, bounds(metadata.constraints));
  }
  return Object.keys(limits).length ? limits : undefined;
}

/**
 * Flattens class-validator errors to `{ field: 'address.city', rules: ['isNotEmpty'] }`, without the
 * values sent; a length or bound rule adds its `limits` (`{ max: 500 }`) for the web's sentence.
 */
export function invalidFields(
  errors: ValidationError[],
  parent = '',
): InvalidField[] {
  return errors.flatMap((e) => {
    const field = parent ? `${parent}.${e.property}` : e.property;
    const rules = e.constraints ? Object.keys(e.constraints) : [];
    const limits = limitsOf(e.target, e.property, rules);
    const own = e.constraints ? [{ field, rules, ...(limits && { limits }) }] : [];
    return [...own, ...invalidFields(e.children ?? [], field)];
  });
}

/** Unknown fields are refused, known ones converted to their DTO types; errors use the API shape. */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    // The checked object reaches `invalidFields` (its class gives the limits); the values sent never do.
    validationError: { target: true, value: false },
    exceptionFactory: (errors: ValidationError[]) =>
      new ApiError(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_FAILED',
        'Certaines informations envoyées sont invalides.',
        invalidFields(errors),
      ),
  });
}
