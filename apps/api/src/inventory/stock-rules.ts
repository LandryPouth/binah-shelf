import { registerDecorator, type ValidationArguments, type ValidationOptions } from 'class-validator';
import { charLength } from '../common/validation/char-length.js';
import { StockMovementType, StockReason } from '../generated/prisma/enums.js';

/*
 * Correcting a copy's stock (story 05-01, decided by the human on 05/12/2026): the same rules as
 * `STOCK_RULES` and `STOCK_REASONS` of packages/shared, which the « Corriger un stock » panel keeps
 * to (stock-rules.spec.ts checks they agree). The database holds them too (migration
 * 20261206120000_stock_movements: Listing_quantity_max, StockMovement_reason_type, StockMovement_note_length).
 */
export const STOCK_MIN = 0;
export const STOCK_MAX = 999;
export const NOTE_MAX = 200;

/** Each reason, in the panel's order, with the signs it may take and the movement type it writes. */
export const STOCK_REASONS = {
  [StockReason.SOLD_IN_SHOP]: { signs: [-1], type: StockMovementType.MANUAL_ADJUSTMENT },
  [StockReason.DAMAGED]: { signs: [-1], type: StockMovementType.DAMAGE },
  [StockReason.LOST]: { signs: [-1], type: StockMovementType.LOSS },
  [StockReason.COUNT_ERROR]: { signs: [-1, 1], type: StockMovementType.MANUAL_ADJUSTMENT },
  [StockReason.RESTOCK_RECEIVED]: { signs: [1], type: StockMovementType.RESTOCK },
} as const satisfies Record<StockReason, { signs: ReadonlyArray<-1 | 1>; type: StockMovementType }>;

/** Whether `reason` may explain a change of `delta` copies (« Réassort reçu » only adds, « Perdu » only takes away). */
export function reasonFits(reason: StockReason, delta: number): boolean {
  const rule = STOCK_REASONS[reason];
  if (!rule || !Number.isInteger(delta) || delta === 0) return false;
  return (rule.signs as ReadonlyArray<number>).includes(delta > 0 ? 1 : -1);
}

/** Control (NUL, escape) and format (zero-width, bidi override) characters: refused in a note, as in a copy's texts. */
export const NOTE_FORBIDDEN = /[\p{Cc}\p{Cf}]/u;

/** Trimmed, inner spaces collapsed (a copy's texts' rule); an empty note is none (`undefined`). Anything else is left for the validators. */
export function tidyNote({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const text = value.trim().replace(/\s+/g, ' ');
  return text === '' ? undefined : text;
}

/** « Note »: 1 to `NOTE_MAX` characters counted as the database counts them (`charLength`), with no control or format character. */
export function StockNote(options?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyName: string | symbol) =>
    registerDecorator({
      name: 'stockNote',
      target: target.constructor,
      propertyName: propertyName as string,
      options: { message: `$property must hold 1 to ${NOTE_MAX} visible characters`, ...options },
      validator: {
        validate: (value: unknown) => typeof value === 'string' && !NOTE_FORBIDDEN.test(value) && charLength(value) >= 1 && charLength(value) <= NOTE_MAX,
      },
    });
}

/** The reason fits the sign of the object's `delta` (`reasonFits`). */
export function FitsDelta(options?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyName: string | symbol) =>
    registerDecorator({
      name: 'fitsDelta',
      target: target.constructor,
      propertyName: propertyName as string,
      options: { message: '$property does not fit the sign of delta', ...options },
      validator: {
        validate: (value: unknown, args: ValidationArguments) =>
          typeof value === 'string' && value in STOCK_REASONS && reasonFits(value as StockReason, (args.object as { delta: number }).delta),
      },
    });
}

/** The stock after the change stays within 0–999: `expectedQuantity + delta`. */
export function KeepsStockInBounds(options?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyName: string | symbol) =>
    registerDecorator({
      name: 'keepsStockInBounds',
      target: target.constructor,
      propertyName: propertyName as string,
      options: { message: `$property would take the stock out of ${STOCK_MIN}–${STOCK_MAX}`, ...options },
      validator: {
        validate: (value: unknown, args: ValidationArguments) => {
          const expected = (args.object as { expectedQuantity: unknown }).expectedQuantity;
          if (typeof value !== 'number' || typeof expected !== 'number') return true; // the field's own validators answer
          const after = expected + value;
          return after >= STOCK_MIN && after <= STOCK_MAX;
        },
      },
    });
}
