import { City, StoreActivityType, StoreSpeciality } from '../generated/prisma/enums.js';
import {
  SHOP_ADDRESS_MAX,
  SHOP_DISTRICT_MAX,
  SHOP_NAME_MAX,
  SHOP_TAGLINE_MAX,
  SHOP_TEXT_FORBIDDEN,
} from './shop-application.dto.js';
import { missingFields } from './shop-application.service.js';
import { REVIEW_REASON_MAX, REVIEW_REASON_MIN, ShopCheck } from './shop-review.dto.js';
import { checksFor } from './shop-review.service.js';
import { SUSPENSION_REASON_MAX, SUSPENSION_REASON_MIN } from './shop-suspension.service.js';
import { slugify } from './slug.js';
import { STORE_ABOUT_FORBIDDEN, STORE_ABOUT_MAX, STORE_CHANGE_FIELDS, STORE_HOURS_MAX, tidyAbout } from './store-change.rules.js';

type Shared = {
  SHOP_RULES: Record<string, unknown>;
  SHOP_REQUIRED_FIELDS: readonly string[];
  SHOP_TEXT_FORBIDDEN: RegExp;
  shopNameHasSlug: (name: string) => boolean;
  SHOP_REVIEW_RULES: Record<string, number>;
  SHOP_SUSPENSION_RULES: Record<string, number>;
  SHOP_CHECKS: readonly string[];
  shopChecksFor: (activityType: StoreActivityType | null) => string[];
  STORE_CHANGE_RULES: { fields: readonly string[]; aboutMax: number; hoursMax: number };
  STORE_ABOUT_FORBIDDEN: RegExp;
  tidyAbout: (value: string) => string;
};

/** Names the web form and the API must judge alike: Latin, accents, ligatures, wide digits, other scripts. */
const NAMES = ['Page Neuve', 'Éclat', 'Œuvres', 'Æsop', '２３７', 'İstanbul', '!!!', '— · —', 'Βιβλία', 'مكتبة', '书店', 'Книги', 'ß', 'ﬁ'];

describe('shop application rules', () => {
  // A variable specifier: the API's build never compiles packages/shared.
  const specifier = '@binah/shared';
  const load = async () => (await import(specifier)) as Shared;

  it('match the ones the web form keeps to (packages/shared)', async () => {
    const { SHOP_RULES } = await load();
    const { cities, specialities, activityTypes, ...bounds } = SHOP_RULES as Record<'cities' | 'specialities' | 'activityTypes', string[]>;
    expect(bounds).toEqual({ nameMax: SHOP_NAME_MAX, districtMax: SHOP_DISTRICT_MAX, taglineMax: SHOP_TAGLINE_MAX, addressMax: SHOP_ADDRESS_MAX });
    // The same cities; the web keeps its own order (the search's « Ville » filter).
    expect([...cities].sort()).toEqual(Object.values(City).sort());
    // The chips and the activity types, in the board's order (story 03-03).
    expect(specialities).toEqual(Object.values(StoreSpeciality));
    expect(activityTypes).toEqual(Object.values(StoreActivityType));
  }, 20_000);

  it('the form refuses exactly the names whose slug would be empty, and the same hidden characters', async () => {
    const shared = await load();
    for (const name of NAMES) expect([name, shared.shopNameHasSlug(name)]).toEqual([name, slugify(name) !== '']);
    expect(shared.SHOP_TEXT_FORBIDDEN.source).toBe(SHOP_TEXT_FORBIDDEN.source);
    expect(shared.SHOP_TEXT_FORBIDDEN.flags).toBe(SHOP_TEXT_FORBIDDEN.flags);
  }, 20_000);

  it('the fields the form asks before sending are the ones the API requires (story 03-03)', async () => {
    const { SHOP_REQUIRED_FIELDS } = await load();
    const empty = { name: '', tagline: null, city: '' as City, district: '', address: null, specialities: [], activityType: null };
    expect(missingFields(empty)).toEqual([...SHOP_REQUIRED_FIELDS]);
    const full = { name: 'Page', tagline: 'Une phrase', city: City.YAOUNDE, district: 'Bastos', address: 'Rue 1', specialities: [StoreSpeciality.NEUF], activityType: StoreActivityType.MARKET_STAND };
    expect(missingFields(full)).toEqual([]);
  }, 20_000);

  it('the review rules and the checks are the API’s (story 03-04)', async () => {
    const shared = await load();
    expect(shared.SHOP_REVIEW_RULES).toEqual({ reasonMin: REVIEW_REASON_MIN, reasonMax: REVIEW_REASON_MAX });
    expect([...shared.SHOP_CHECKS]).toEqual(Object.values(ShopCheck));
    for (const kind of [...Object.values(StoreActivityType), null]) expect(shared.shopChecksFor(kind)).toEqual(checksFor(kind));
  }, 20_000);

  it('the suspension reason’s bounds are the API’s (story 10-03)', async () => {
    const shared = await load();
    expect(shared.SHOP_SUSPENSION_RULES).toEqual({ reasonMin: SUSPENSION_REASON_MIN, reasonMax: SUSPENSION_REASON_MAX });
  }, 20_000);

  it('the storefront’s change rules are the API’s (story 03-07)', async () => {
    const shared = await load();
    expect(shared.STORE_CHANGE_RULES).toEqual({ fields: [...STORE_CHANGE_FIELDS], aboutMax: STORE_ABOUT_MAX, hoursMax: STORE_HOURS_MAX });
    expect(shared.STORE_ABOUT_FORBIDDEN.source).toBe(STORE_ABOUT_FORBIDDEN.source);
    for (const text of ['  a  b \r\n\r\n\r\n c ', '\tx\u00a0y\n\n\n\nz', ''])
      expect(shared.tidyAbout(text)).toBe(tidyAbout(text));
  }, 20_000);
});
