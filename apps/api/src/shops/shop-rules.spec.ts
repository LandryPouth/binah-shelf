import { City } from '../generated/prisma/enums.js';
import { SHOP_DISTRICT_MAX, SHOP_NAME_MAX, SHOP_TEXT_FORBIDDEN } from './shop-application.dto.js';
import { slugify } from './slug.js';

type Shared = {
  SHOP_RULES: Record<string, unknown>;
  SHOP_TEXT_FORBIDDEN: RegExp;
  shopNameHasSlug: (name: string) => boolean;
};

/** Names the web form and the API must judge alike: Latin, accents, ligatures, wide digits, other scripts. */
const NAMES = ['Page Neuve', 'Éclat', 'Œuvres', 'Æsop', '２３７', 'İstanbul', '!!!', '— · —', 'Βιβλία', 'مكتبة', '书店', 'Книги', 'ß', 'ﬁ'];

describe('shop application rules', () => {
  // A variable specifier: the API's build never compiles packages/shared.
  const specifier = '@binah/shared';
  const load = async () => (await import(specifier)) as Shared;

  it('match the ones the web form keeps to (packages/shared)', async () => {
    const { SHOP_RULES } = await load();
    const { cities, ...bounds } = SHOP_RULES as { cities: string[] };
    expect(bounds).toEqual({ nameMax: SHOP_NAME_MAX, districtMax: SHOP_DISTRICT_MAX });
    // The same cities; the web keeps its own order (the search's « Ville » filter).
    expect([...cities].sort()).toEqual(Object.values(City).sort());
  }, 20_000);

  it('the form refuses exactly the names whose slug would be empty, and the same hidden characters', async () => {
    const shared = await load();
    for (const name of NAMES) expect([name, shared.shopNameHasSlug(name)]).toEqual([name, slugify(name) !== '']);
    expect(shared.SHOP_TEXT_FORBIDDEN.source).toBe(SHOP_TEXT_FORBIDDEN.source);
    expect(shared.SHOP_TEXT_FORBIDDEN.flags).toBe(SHOP_TEXT_FORBIDDEN.flags);
  }, 20_000);
});
