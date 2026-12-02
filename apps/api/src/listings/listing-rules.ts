import { registerDecorator, type ValidationOptions } from 'class-validator';

/*
 * A seller's copy (story 04-02, decided by the human on 02/12/2026): the same bounds as
 * `LISTING_RULES` of packages/shared, which the web form keeps to (listing-rules.spec.ts checks
 * they agree). The database holds them too (migration 20261202150000_listing_status).
 */
export const PRICE_MIN_XAF = 100;
export const PRICE_MAX_XAF = 500_000;
export const QUANTITY_MIN = 1;
export const QUANTITY_MAX = 99;
export const DESCRIPTION_MAX = 500;
export const SELLER_REF_MAX = 40;
/** The condition whose defects must be written. */
export const DEFECTS_REQUIRED_FOR = 'ACCEPTABLE';

/** Control (NUL, escape) and format (zero-width, bidi override) characters: `LISTING_TEXT_FORBIDDEN` of packages/shared. */
export const LISTING_TEXT_FORBIDDEN = /[\p{Cc}\p{Cf}]/u;

/** Trimmed, inner spaces collapsed; an empty text is none (`undefined`). Anything else is left for the validators. */
export function tidyText({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const text = value.trim().replace(/\s+/g, ' ');
  return text === '' ? undefined : text;
}

/** The length of a text as Postgres `char_length` counts it: in code points, so the API never accepts what a CHECK refuses. */
export function charLength(value: string): number {
  let count = 0;
  for (const _ of value) count += 1;
  return count;
}

/** A text of 1 to `max` characters (code points), with no control or format character. */
export function ListingText(max: number, options?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyName: string | symbol) =>
    registerDecorator({
      name: 'listingText',
      target: target.constructor,
      propertyName: propertyName as string,
      constraints: [max],
      options: { message: `$property must hold 1 to ${max} visible characters`, ...options },
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && !LISTING_TEXT_FORBIDDEN.test(value) && charLength(value) >= 1 && charLength(value) <= max,
      },
    });
}
