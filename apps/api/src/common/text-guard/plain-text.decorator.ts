import { registerDecorator, type ValidationOptions } from 'class-validator';
import { checkPlainText, type TextGuardReason } from './text-guard.js';

/**
 * The rule names a refused text carries in `VALIDATION_FAILED` details (`rules`), one per reason
 * of the contact-details guard (story 14-02). The length stays the field's own rule.
 */
export const TEXT_GUARD_RULES = {
  html: 'TEXT_CONTAINS_HTML',
  email: 'TEXT_CONTAINS_EMAIL',
  link: 'TEXT_CONTAINS_LINK',
  phone: 'TEXT_CONTAINS_PHONE',
} as const satisfies Record<Exclude<TextGuardReason, 'tooLong'>, string>;

type GuardedReason = keyof typeof TEXT_GUARD_RULES;

/** The guard's reason for this value, `null` when it passes or is not a string (other rules judge it). */
function reasonOf(value: unknown, multiline: boolean): GuardedReason | null {
  if (typeof value !== 'string') return null;
  // The length is the field's own rule (`@ListingText`, `@CharLength`): only contact details here.
  const result = checkPlainText(value, { max: Number.MAX_SAFE_INTEGER, multiline });
  return result.ok || result.reason === 'tooLong' ? null : result.reason;
}

/**
 * No phone number, link, email or HTML in a text a seller publishes (story 14-02): one
 * class-validator rule per reason, so a refused field names `TEXT_CONTAINS_PHONE` (…) in the
 * 400's details. Existing texts are never rewritten: the rule runs only on a value sent.
 */
export function PlainText(options: { multiline?: boolean } = {}, validationOptions?: ValidationOptions): PropertyDecorator {
  const multiline = options.multiline ?? false;
  return (target: object, propertyName: string | symbol) => {
    for (const [reason, rule] of Object.entries(TEXT_GUARD_RULES) as [GuardedReason, string][]) {
      registerDecorator({
        name: rule,
        target: target.constructor,
        propertyName: propertyName as string,
        options: { message: `$property must not hold ${reason === 'html' ? 'HTML' : `a ${reason}`}`, ...validationOptions },
        validator: { validate: (value: unknown) => reasonOf(value, multiline) !== reason },
      });
    }
  };
}
