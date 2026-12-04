/**
 * The length of a text as Postgres `char_length` counts it: in code points (an emoji is one),
 * the web's copy of `apps/api/src/common/validation/char-length.ts` (the API's build does not
 * compile this package; listing-rules.spec.ts checks they agree). Not `.length` (UTF-16 units).
 */
export function charLength(value: string): number {
  let count = 0;
  for (const _ of value) count += 1;
  return count;
}
