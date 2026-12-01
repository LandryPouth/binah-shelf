import { City } from '../generated/prisma/enums.js';
import { SHOP_DISTRICT_MAX, SHOP_NAME_MAX } from './shop-application.dto.js';

describe('shop application rules', () => {
  it('match the ones the web form keeps to (packages/shared)', async () => {
    // A variable specifier: the API's build never compiles packages/shared.
    const shared = '@binah/shared';
    const { SHOP_RULES } = (await import(shared)) as { SHOP_RULES: Record<string, unknown> };
    expect({ nameMax: SHOP_NAME_MAX, districtMax: SHOP_DISTRICT_MAX, cities: Object.values(City) }).toEqual(SHOP_RULES);
  }, 20_000);
});
