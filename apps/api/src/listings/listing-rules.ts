import { registerDecorator, type ValidationOptions } from 'class-validator';
import { charLength } from '../common/validation/char-length.js';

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

/**
 * A text of 1 to `max` characters counted as the database counts them (`charLength` of
 * common/validation, the one implementation), with no control or format character.
 */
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

/*
 * A copy's photos (story 04-03, decided by the human on 02/12/2026): `PHOTO_RULES` of
 * packages/shared, which the photo section keeps to (listing-rules.spec.ts checks they agree).
 */
export const PHOTOS_MAX = 6;
/** 10 MB, as Cloudinary reports the stored asset (the client's size is never trusted). */
export const PHOTO_BYTES_MAX = 10 * 1024 * 1024;
/** Cloudinary's `format` of an accepted photo (the preset's allowed formats). */
export const PHOTO_FORMATS = ['jpg', 'jpeg', 'png', 'webp', 'heic'] as const;
/** The condition a copy may be published in without a photo (its generated cover is drawn). */
export const PHOTO_OPTIONAL_FOR = 'NEW';
/** Cloudinary's preset limits each side to 2000 px (incoming transformation `c_limit`); bigger means the preset was skipped. */
export const PHOTO_SIDE_MAX = 2000;
