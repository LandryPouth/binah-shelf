import { REFERENCE_RULES } from './edition-proposal.dto.js';
import { isbn13Of } from './isbn.js';

type Shared = { REFERENCE_RULES: Record<string, unknown>; isbn13Of: (typed: string) => string | null };

const TYPED = ['9782708701236', '978-2-7087-0123-6', '2708701231', '080442957X', '0-8044-2957-x', '9782708701231', '2708701230', '', '123', 'X804429570', '９７８２７０８７０１２３６', '4006381333931', '0000000000000', '0000000000', '9780000000002'];

describe('reference rules (story 04-04)', () => {
  // A variable specifier: the API's build never compiles packages/shared.
  const specifier = '@binah/shared';
  const load = async () => (await import(specifier)) as Shared;

  it('match the ones the web form keeps to (packages/shared)', async () => {
    expect((await load()).REFERENCE_RULES).toEqual(REFERENCE_RULES);
  });

  it('read an ISBN alike', async () => {
    const shared = await load();
    for (const typed of TYPED) expect(shared.isbn13Of(typed), typed).toBe(isbn13Of(typed));
  });
});
