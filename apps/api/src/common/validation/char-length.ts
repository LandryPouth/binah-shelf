import { registerDecorator, type ValidationOptions } from 'class-validator';

/**
 * The length of a text as Postgres `char_length` counts it: in code points. Not `.length`
 * (UTF-16 units: an emoji counts 2) nor validator.js `isLength` (it skips the variation
 * selectors U+FE0E/U+FE0F that Postgres counts), so a text the API accepts is never refused
 * by a column's CHECK afterwards.
 */
export function charLength(value: string): number {
  let count = 0;
  for (const _ of value) count += 1;
  return count;
}

/** `@Length(min, max)` counted like the database (`charLength`). */
export function CharLength(min: number, max: number, options?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyName: string | symbol) =>
    registerDecorator({
      name: 'charLength',
      target: target.constructor,
      propertyName: propertyName as string,
      constraints: [min, max],
      options: { message: `$property must hold between ${min} and ${max} characters`, ...options },
      validator: {
        validate: (value: unknown) => typeof value === 'string' && charLength(value) >= min && charLength(value) <= max,
      },
    });
}
