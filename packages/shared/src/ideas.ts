import { charLength } from './text.ts';

/**
 * « Une idée ? » (story 10-01): the bounds of an idea's text and of the page it was sent from, as
 * the API checks them (`apps/api/src/support/idea-rules.ts`; `idea-rules.spec.ts` holds them equal).
 * The text is trimmed and its spaces collapsed before it is counted, in code points.
 */
export const IDEA_RULES = { textMin: 10, textMax: 1000, pageMax: 200 } as const;

/** The text as the API keeps it: trimmed, runs of spaces made one (line breaks kept). */
export function tidyIdeaText(value: string): string {
  return value
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Whether `value` may be sent as an idea. */
export function ideaTextFits(value: string): boolean {
  const length = charLength(tidyIdeaText(value));
  return length >= IDEA_RULES.textMin && length <= IDEA_RULES.textMax;
}
