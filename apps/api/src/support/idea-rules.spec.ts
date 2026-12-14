import { charLength } from '../common/validation/char-length.js';
import { IDEA_PAGE_MAX, IDEA_PAGE_PATTERN, IDEA_TEXT_MAX, IDEA_TEXT_MIN, tidyIdeaText } from './idea-rules.js';

type Shared = {
  IDEA_RULES: { textMin: number; textMax: number; pageMax: number };
  tidyIdeaText: (value: string) => string;
  ideaTextFits: (value: string) => boolean;
};

const TEXTS = ['  Pouvoir   réserver  ', 'ligne\n\n\n\nautre', ' a \n b ', '📚 livre', 'x'.repeat(1001), '\tTab nbsp'];

describe('idea rules (story 10-01): the API and the web agree', () => {
  // A variable specifier: the API's build never compiles packages/shared.
  const specifier = '@binah/shared';
  const load = async () => (await import(specifier)) as Shared;

  it('has the same bounds', async () => {
    const shared = await load();
    expect(shared.IDEA_RULES).toEqual({ textMin: IDEA_TEXT_MIN, textMax: IDEA_TEXT_MAX, pageMax: IDEA_PAGE_MAX });
  });

  it('tidies a text the same way, and agrees on what fits', async () => {
    const shared = await load();
    for (const text of TEXTS) {
      expect(shared.tidyIdeaText(text)).toBe(tidyIdeaText(text));
      const length = charLength(tidyIdeaText(text));
      expect(shared.ideaTextFits(text)).toBe(length >= IDEA_TEXT_MIN && length <= IDEA_TEXT_MAX);
    }
  });

  it('takes a path of the site as page, never a host', () => {
    for (const page of ['/help', '/fr/help#idee', '/seller/stock?x=1']) expect(IDEA_PAGE_PATTERN.test(page)).toBe(true);
    for (const page of ['//evil.example', 'https://x.example/help', 'help', '/a b', '/x\\y', '/\u0000']) expect(IDEA_PAGE_PATTERN.test(page)).toBe(false);
  });
});
