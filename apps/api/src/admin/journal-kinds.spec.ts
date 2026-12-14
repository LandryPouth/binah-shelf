import { ACTION_KINDS, JOURNAL_KINDS, JOURNAL_PAGE_MAX, actionsOf, kindOf } from './journal-kinds.js';

type Shared = { AUDIT_KINDS: Record<string, string>; AUDIT_KIND_NAMES: readonly string[]; JOURNAL_PAGE_MAX: number };

describe('journal kinds (story 10-02): the API and the web agree', () => {
  // A variable specifier: the API's build never compiles packages/shared.
  const specifier = '@binah/shared';
  const load = async () => (await import(specifier)) as Shared;

  it('has the same table, kinds and page size', async () => {
    const shared = await load();
    expect(ACTION_KINDS).toEqual(shared.AUDIT_KINDS);
    expect([...JOURNAL_KINDS]).toEqual([...shared.AUDIT_KIND_NAMES]);
    expect(JOURNAL_PAGE_MAX).toBe(shared.JOURNAL_PAGE_MAX);
  });

  it('names a kind per code, none for an unlisted one, and the codes of a kind', () => {
    expect(kindOf('SHOP_APPROVED')).toBe('shops');
    expect(kindOf('SHOP_SUSPENDED')).toBe('moderation');
    expect(kindOf('toString')).toBeNull();
    expect(kindOf('SOMETHING_NEW')).toBeNull();
    expect(actionsOf('callbacks')).toEqual(['PHONE_CALLBACK_REQUESTED', 'PHONE_CALLBACK_DONE']);
  });
});
