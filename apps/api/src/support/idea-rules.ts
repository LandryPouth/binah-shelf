/**
 * The bounds of an idea (story 10-01), the API's copy of `IDEA_RULES` / `tidyIdeaText` in
 * `@binah/shared` (the API's build never compiles that package); `idea-rules.spec.ts` holds them
 * equal. The CHECKs of migration `…_ideas` repeat the bounds.
 */
export const IDEA_TEXT_MIN = 10;
export const IDEA_TEXT_MAX = 1000;
export const IDEA_PAGE_MAX = 200;

/** Trimmed, runs of spaces made one, at most one blank line in a row. */
export function tidyIdeaText(value: string): string {
  return value
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** A path of the site (`/help`, `/fr/help#idee`): one leading slash, no host, no scheme, no control character. */
export const IDEA_PAGE_PATTERN = /^\/(?!\/)[^\s\p{Cc}\p{Cf}\\]*$/u;
