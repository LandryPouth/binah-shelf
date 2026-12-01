/** A shop's slug as the address carries it: lower-case ASCII letters, digits, single hyphens. */
export const SLUG_MAX = 100;

/**
 * The slug a shop's name gives (story 03-01): accents dropped, anything else than a letter or
 * a digit becomes one hyphen, none at either end. « Page Neuve » → `page-neuve`; « !!! » → ''.
 */
export function slugify(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, SLUG_MAX)
    .replace(/^-+|-+$/g, '');
}

/**
 * `base` when free, else `base-2`, `base-3`… the first one not in `taken` (the slugs already
 * stored that are `base` or `base-<n>`).
 */
export function freeSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
}
