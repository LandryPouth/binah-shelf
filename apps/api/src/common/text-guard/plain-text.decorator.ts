import { registerDecorator, type ValidationOptions } from 'class-validator';
import { CONTACT_KINDS, checkPlainText, type ContactKind, type TextGuardReason } from './text-guard.js';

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

/** The last value judged, so the four rules of a field run the guard once (review round 2). */
let last: { value: string; multiline: boolean; kinds: readonly ContactKind[]; reason: GuardedReason | null } | null = null;

/**
 * The guard's reason for this value, `null` when it passes or is not a string (other rules judge
 * it). A value far longer than the field allows is left to the field's length rule, which refuses
 * it: the guard never reads more than twice the field's length (review round 2).
 */
function reasonOf(value: unknown, multiline: boolean, max: number, kinds: readonly ContactKind[]): GuardedReason | null {
  if (typeof value !== 'string' || value.length > max * 2) return null;
  if (last && last.value === value && last.multiline === multiline && last.kinds === kinds) return last.reason;
  // The length is the field's own rule (`@ListingText`, `@CharLength`): only contact details here.
  const result = checkPlainText(value, { max: Number.MAX_SAFE_INTEGER, multiline, kinds });
  const reason = result.ok || result.reason === 'tooLong' ? null : result.reason;
  last = { value, multiline, kinds, reason };
  return reason;
}

/**
 * No phone number, link, email or HTML in a text a seller publishes (story 14-02): one
 * class-validator rule per reason, so a refused field names `TEXT_CONTAINS_PHONE` (…) in the
 * 400's details. Existing texts are never rewritten: the rule runs only on a value sent. `max` is
 * the field's own length limit; `kinds` the contact details looked for (all when left out: the shop
 * name looks for phones and emails only); `{ each: true }` in `validationOptions` judges each item
 * of a list.
 */
export function PlainText(
  options: { max: number; multiline?: boolean; kinds?: readonly ContactKind[] },
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  const multiline = options.multiline ?? false;
  const { max, kinds = CONTACT_KINDS } = options;
  return (target: object, propertyName: string | symbol) => {
    for (const reason of kinds) {
      const rule = TEXT_GUARD_RULES[reason];
      registerDecorator({
        name: rule,
        target: target.constructor,
        propertyName: propertyName as string,
        options: { message: `$property must not hold ${reason === 'html' ? 'HTML' : `a ${reason}`}`, ...validationOptions },
        validator: { validate: (value: unknown) => reasonOf(value, multiline, max, kinds) !== reason },
      });
    }
  };
}
