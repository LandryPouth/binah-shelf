import { HandoverMode } from '../generated/prisma/enums.js';
import { districtGrid } from '../shops/public/index.js';
import { type CheckoutOptions, decideHandover, type HandoverChoice, slotKey } from './handover-choice.js';

// Saturday 12 December 2026, 08:00 in Douala (UTC+1).
const NOW = new Date('2026-12-12T07:00:00Z');

const BASTOS = { id: 'z-bastos', position: 0, districts: ['Bastos', 'Nlongkak', 'Étoa-Meki'], restOfCity: false, city: 'YAOUNDE', delay: 'NEXT_DAY', feeXaf: 1000 } as const;
const REST = { id: 'z-rest', position: 1, districts: [], restOfCity: true, city: 'YAOUNDE', delay: 'WITHIN_48H', feeXaf: 2000 } as const;

const SATURDAY_MORNING = { date: '2026-12-12', weekday: 6, today: true, from: 8 * 60, to: 12 * 60 };
const SATURDAY_AFTERNOON = { date: '2026-12-12', weekday: 6, today: true, from: 12 * 60, to: 17 * 60 };

function options(over: Partial<CheckoutOptions> = {}): CheckoutOptions {
  const zones = over.zones ?? [{ ...BASTOS, districts: [...BASTOS.districts] }, { ...REST, districts: [] }];
  return {
    zones,
    grid: districtGrid(zones),
    pickup: { address: 'Rue 1.839, Bastos', district: 'Bastos', city: 'YAOUNDE', note: 'en face de la pharmacie', slots: [SATURDAY_MORNING, SATURDAY_AFTERNOON] },
    paused: null,
    ...over,
  };
}

const RECIPIENT = { name: 'Aïcha N.', phone: '+237690123456' };
const toBastos = (over: Partial<Extract<HandoverChoice, { zoneId: string }>> = {}): HandoverChoice => ({
  mode: 'SELLER_DELIVERY',
  zoneId: 'z-bastos',
  feeXaf: 1000,
  recipient: RECIPIENT,
  place: { city: 'YAOUNDE', district: 'Bastos', addressLine: 'Rue 1.839, portail bleu', landmark: 'après la pharmacie' },
  ...over,
});

// A variable specifier: the API's build never compiles packages/shared.
const specifier = '@binah/shared';

it('two handover modes, the same in packages/shared (story 07-08)', async () => {
  const { HANDOVER_MODES } = (await import(specifier)) as { HANDOVER_MODES: readonly string[] };
  expect(Object.values(HandoverMode).sort()).toEqual([...HANDOVER_MODES].sort());
  expect(Object.values(HandoverMode).sort()).toEqual(['CUSTOMER_PICKUP', 'SELLER_DELIVERY']);
});

describe('decideHandover (story 07-04): the reader’s choice against the shop’s current options', () => {
  it('delivery to Bastos: the zone’s fee and the full snapshot', () => {
    expect(decideHandover(options(), toBastos(), NOW)).toEqual({
      ok: true,
      mode: 'SELLER_DELIVERY',
      feeXaf: 1000,
      snapshot: {
        zoneLabel: 'Bastos, Nlongkak, Étoa-Meki',
        delayLabel: 'Demain',
        delay: 'NEXT_DAY',
        restOfCity: null,
        recipientName: 'Aïcha N.',
        recipientPhone: '+237690123456',
        district: 'Bastos',
        addressLine: 'Rue 1.839, portail bleu',
        landmark: 'après la pharmacie',
        pickupAddress: null,
        pickupSlot: null,
        pickupDay: null,
        pickupFrom: null,
        pickupTo: null,
      },
    });
  });

  it('a district is matched without case or accents, and kept as the reader wrote it', () => {
    const decided = decideHandover(options(), toBastos({ place: { city: 'YAOUNDE', district: 'etoa-meki', addressLine: 'Rue 3', landmark: null } }), NOW);
    expect(decided).toMatchObject({ ok: true, feeXaf: 1000, snapshot: { district: 'etoa-meki' } });
  });

  it('« Reste de Yaoundé » covers a district no other zone names: the shop delivers it itself (story 07-08)', () => {
    const decided = decideHandover(
      options(),
      { mode: 'SELLER_DELIVERY', zoneId: 'z-rest', feeXaf: 2000, recipient: RECIPIENT, place: { city: 'YAOUNDE', district: 'Mvog-Mbi', addressLine: 'Rue 4', landmark: null } },
      NOW,
    );
    expect(decided).toMatchObject({ ok: true, mode: 'SELLER_DELIVERY', feeXaf: 2000, snapshot: { zoneLabel: 'Reste de Yaoundé', district: 'Mvog-Mbi', delayLabel: 'Sous 48 h', delay: 'WITHIN_48H', restOfCity: 'YAOUNDE' } });
    expect((decided as { snapshot: object }).snapshot).not.toHaveProperty('carrier');
  });

  it('« Reste de Yaoundé » does not cover a district another zone names: that zone’s fee applies, so the choice is stale', () => {
    const decided = decideHandover(
      options(),
      { mode: 'SELLER_DELIVERY', zoneId: 'z-rest', feeXaf: 2000, recipient: RECIPIENT, place: { city: 'YAOUNDE', district: 'Bastos', addressLine: 'Rue 4', landmark: null } },
      NOW,
    );
    expect(decided).toEqual({ ok: false });
  });

  it('district resolves its zone; a stale fee is refused (story 07-08)', () => {
    // « nlongkak » is Bastos's zone: its fee, whatever the case or accents.
    expect(decideHandover(options(), toBastos({ place: { city: 'YAOUNDE', district: 'nlongkak', addressLine: 'Rue 2', landmark: null } }), NOW)).toMatchObject({ ok: true, feeXaf: 1000 });
    // The seller repriced Nlongkak's zone after the page loaded: the page's 1 000 F is stale.
    const repriced = options({ zones: [{ ...BASTOS, districts: [...BASTOS.districts], feeXaf: 1200 }, { ...REST, districts: [] }] });
    expect(decideHandover(repriced, toBastos({ place: { city: 'YAOUNDE', district: 'Nlongkak', addressLine: 'Rue 2', landmark: null } }), NOW)).toEqual({ ok: false });
    // A named district sent under the rest of the city: its own zone's price applies, so the choice is stale.
    expect(decideHandover(options(), toBastos({ zoneId: 'z-rest', feeXaf: 2000, place: { city: 'YAOUNDE', district: 'Nlongkak', addressLine: 'Rue 2', landmark: null } }), NOW)).toEqual({ ok: false });
  });

  it('pickup on a slot offered: fee 0, the shop’s address and the slot’s words', () => {
    const decided = decideHandover(options(), { mode: 'CUSTOMER_PICKUP', slot: slotKey(SATURDAY_MORNING), feeXaf: 0, recipient: RECIPIENT }, NOW);
    expect(decided).toEqual({
      ok: true,
      mode: 'CUSTOMER_PICKUP',
      feeXaf: 0,
      snapshot: {
        zoneLabel: null,
        delayLabel: null,
        delay: null,
        restOfCity: null,
        recipientName: 'Aïcha N.',
        recipientPhone: '+237690123456',
        district: null,
        addressLine: null,
        landmark: null,
        pickupAddress: 'Rue 1.839, Bastos · en face de la pharmacie',
        pickupSlot: 'Aujourd’hui 12 déc. · 8 h – 12 h',
        pickupDay: '2026-12-12',
        pickupFrom: 8 * 60,
        pickupTo: 12 * 60,
      },
    });
  });

  it('a slot on another day reads its weekday', () => {
    const monday = { date: '2026-12-14', weekday: 1, today: false, from: 9 * 60, to: 12 * 60 };
    const decided = decideHandover(options({ pickup: { ...options().pickup, slots: [monday] } }), { mode: 'CUSTOMER_PICKUP', slot: slotKey(monday), feeXaf: 0, recipient: RECIPIENT }, NOW);
    expect(decided).toMatchObject({ ok: true, snapshot: { pickupSlot: 'Lundi 14 déc. · 9 h – 12 h', pickupDay: '2026-12-14', pickupFrom: 9 * 60, pickupTo: 12 * 60 } });
  });

  it('a shop with no address keeps its district as the pickup point', () => {
    const decided = decideHandover(options({ pickup: { ...options().pickup, address: null, note: null } }), { mode: 'CUSTOMER_PICKUP', slot: slotKey(SATURDAY_MORNING), feeXaf: 0, recipient: RECIPIENT }, NOW);
    expect(decided).toMatchObject({ ok: true, snapshot: { pickupAddress: 'Bastos' } });
  });

  describe('a stale choice is refused, never repriced', () => {
    const stale: Array<[string, CheckoutOptions, HandoverChoice]> = [
      ['the fee changed after the page loaded', options({ zones: [{ ...BASTOS, districts: [...BASTOS.districts], feeXaf: 1500 }] }), toBastos()],
      ['the zone is gone (the settings were saved again)', options({ zones: [{ ...REST, districts: [] }] }), toBastos()],
      ['a district no zone covers and no « reste de la ville »', options({ zones: [{ ...BASTOS, districts: [...BASTOS.districts] }] }), toBastos({ place: { city: 'YAOUNDE', district: 'Mvog-Mbi', addressLine: 'Rue 4', landmark: null } })],
      ['a district of another city', options(), toBastos({ place: { city: 'DOUALA', district: 'Bastos', addressLine: 'Rue 4', landmark: null } })],
      ['a pickup slot passed while the page was open', options({ pickup: { ...options().pickup, slots: [SATURDAY_AFTERNOON] } }), { mode: 'CUSTOMER_PICKUP', slot: slotKey(SATURDAY_MORNING), feeXaf: 0, recipient: RECIPIENT }],
      ['a pickup slot never offered', options(), { mode: 'CUSTOMER_PICKUP', slot: '2026-12-25-am', feeXaf: 0, recipient: RECIPIENT }],
      ['a pickup with a fee the reader saw as not 0', options(), { mode: 'CUSTOMER_PICKUP', slot: slotKey(SATURDAY_MORNING), feeXaf: 500, recipient: RECIPIENT }],
    ];
    it.each(stale)('%s', (_why, current, choice) => {
      expect(decideHandover(current, choice, NOW)).toEqual({ ok: false });
    });
  });

  it('slotKey names a half-day by its date and side: the morning’s start may move (« today » starts at the next quarter), its key does not', () => {
    expect(slotKey(SATURDAY_MORNING)).toBe('2026-12-12-am');
    expect(slotKey({ ...SATURDAY_MORNING, from: 10 * 60 + 15 })).toBe('2026-12-12-am');
    expect(slotKey(SATURDAY_AFTERNOON)).toBe('2026-12-12-pm');
  });
});
