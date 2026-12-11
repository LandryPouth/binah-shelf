import {
  CARRIER_NAME_MAX,
  DELIVERY_NOTE_MAX,
  DISTRICT_MAX,
  DISTRICTS_MAX,
  FEE_MAX_XAF,
  FEE_MIN_XAF,
  PAUSE_DAYS_MAX,
  PICKUP_SLOTS,
  ZONES_MAX,
  districtKey,
  pausedNow,
  pauseProblem,
  pickupSlots,
  twiceNamed,
  weekdayOf,
} from './delivery-rules.js';
import { DeliveryCarrier, DeliveryDelay } from '../generated/prisma/enums.js';

type Shared = {
  DELIVERY_RULES: Record<string, unknown>;
  DELIVERY_DELAYS: readonly string[];
  DELIVERY_CARRIERS: readonly string[];
  districtKey: (value: string) => string;
  pickupSlotLabel: (slot: unknown) => string;
};

// A variable specifier: the API's build never compiles packages/shared.
const specifier = '@binah/shared';
const load = async () => (await import(specifier)) as Shared;

/** Mon–Fri 9 h–19 h, Sat 9 h–15 h, Sun closed (criterion 4). */
const WEEK = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, opensAt: 540, closesAt: 1140 })).concat([{ weekday: 6, opensAt: 540, closesAt: 900 }]);

describe('delivery rules (story 07-03)', () => {
  it('match the ones the settings page keeps to (packages/shared)', async () => {
    const shared = await load();
    expect(shared.DELIVERY_RULES).toEqual({
      zonesMax: ZONES_MAX,
      districtsMax: DISTRICTS_MAX,
      districtMax: DISTRICT_MAX,
      carrierNameMax: CARRIER_NAME_MAX,
      feeMin: FEE_MIN_XAF,
      feeMax: FEE_MAX_XAF,
      noteMax: DELIVERY_NOTE_MAX,
      pauseDaysMax: PAUSE_DAYS_MAX,
      pickupSlots: PICKUP_SLOTS,
    });
    expect([...shared.DELIVERY_DELAYS]).toEqual(Object.values(DeliveryDelay));
    expect([...shared.DELIVERY_CARRIERS]).toEqual(Object.values(DeliveryCarrier));
    for (const d of ['Étoa-Méki', '  Mvog  Ada ', 'BASTOS']) expect(shared.districtKey(d)).toBe(districtKey(d));
  });

  it('next three open half-days: a Friday at 17 h 30 in Douala', async () => {
    const friday = new Date('2026-12-11T16:30:00Z'); // 17 h 30 in Douala (UTC+1)
    expect(weekdayOf('2026-12-11')).toBe(5);
    const slots = pickupSlots(WEEK, friday);
    expect(slots).toEqual([
      { date: '2026-12-11', weekday: 5, today: true, from: 1050, to: 1140 },
      { date: '2026-12-12', weekday: 6, today: false, from: 540, to: 720 },
      { date: '2026-12-12', weekday: 6, today: false, from: 720, to: 900 },
    ]);
    const { pickupSlotLabel } = await load();
    expect(slots.map((s) => pickupSlotLabel(s).replace(/ /g, ' '))).toEqual(['Aujourd’hui · 17 h 30 – 19 h', 'Samedi · 9 h – 12 h', 'Samedi · 12 h – 15 h']);
  });

  it('today starts at the next quarter hour; a closed Sunday is skipped; no open day, no slot', () => {
    // Friday 18 h 46: the next quarter is 19 h, when the afternoon ends: Saturday comes first. At 18 h 44, 18 h 45 – 19 h.
    expect(pickupSlots(WEEK, new Date('2026-12-11T17:46:00Z'))[0]).toEqual({ date: '2026-12-12', weekday: 6, today: false, from: 540, to: 720 });
    expect(pickupSlots(WEEK, new Date('2026-12-11T17:44:00Z'))[0]).toEqual({ date: '2026-12-11', weekday: 5, today: true, from: 1125, to: 1140 });
    // Saturday 16 h: Sunday closed, Monday's morning and afternoon, then Tuesday's morning.
    expect(pickupSlots(WEEK, new Date('2026-12-12T15:00:00Z')).map((s) => [s.date, s.from])).toEqual([
      ['2026-12-14', 540],
      ['2026-12-14', 720],
      ['2026-12-15', 540],
    ]);
    // A day open only in the afternoon has one half-day; one open day a week still gives three.
    expect(pickupSlots([{ weekday: 1, opensAt: 840, closesAt: 1080 }], new Date('2026-12-11T08:00:00Z'))).toEqual([
      { date: '2026-12-14', weekday: 1, today: false, from: 840, to: 1080 },
      { date: '2026-12-21', weekday: 1, today: false, from: 840, to: 1080 },
      { date: '2026-12-28', weekday: 1, today: false, from: 840, to: 1080 },
    ]);
    expect(pickupSlots([], new Date())).toEqual([]);
  });

  it('a district named twice, case and accents aside, or the rest of a city twice', () => {
    expect(twiceNamed([{ districts: ['Bastos', 'Etoa-Meki'], restOfCity: false, city: 'YAOUNDE' }, { districts: ['étoa-méki'], restOfCity: false, city: 'YAOUNDE' }])).toBe('étoa-méki');
    expect(twiceNamed([{ districts: ['Bastos', ' bastos '], restOfCity: false, city: 'YAOUNDE' }])).toBe('bastos');
    expect(twiceNamed([{ districts: [], restOfCity: true, city: 'YAOUNDE' }, { districts: [], restOfCity: true, city: 'YAOUNDE' }])).toBe('YAOUNDE');
    // The same name in two cities is two districts.
    expect(twiceNamed([{ districts: ['Bonapriso'], restOfCity: false, city: 'DOUALA' }, { districts: ['Bonapriso'], restOfCity: false, city: 'YAOUNDE' }, { districts: [], restOfCity: true, city: 'DOUALA' }])).toBeNull();
  });

  it('a pause: from ≤ until, not past, at most 60 days ahead; both ends included', () => {
    const now = new Date('2026-12-10T09:00:00Z');
    expect(pauseProblem({ from: '2026-12-24', until: '2026-12-26', note: null }, now)).toBeNull();
    expect(pauseProblem({ from: '2026-12-26', until: '2026-12-24', note: null }, now)).toMatch(/après son début/);
    expect(pauseProblem({ from: '2026-12-01', until: '2026-12-09', note: null }, now)).toMatch(/aujourd’hui ou plus tard/);
    expect(pauseProblem({ from: '2026-12-10', until: '2027-02-08', note: null }, now)).toBeNull();
    expect(pauseProblem({ from: '2026-12-10', until: '2027-02-09', note: null }, now)).toMatch(/60 jours/);
    const pause = { from: '2026-12-24', until: '2026-12-26', note: null };
    expect(pausedNow(pause, new Date('2026-12-23T22:59:00Z'))).toBe(false); // 23 h 59 on the 23rd in Douala
    expect(pausedNow(pause, new Date('2026-12-23T23:00:00Z'))).toBe(true); // midnight on the 24th
    expect(pausedNow(pause, new Date('2026-12-25T12:00:00Z'))).toBe(true);
    expect(pausedNow(pause, new Date('2026-12-26T22:59:00Z'))).toBe(true);
    expect(pausedNow(pause, new Date('2026-12-26T23:00:00Z'))).toBe(false);
    expect(pausedNow(null, new Date())).toBe(false);
  });
});
