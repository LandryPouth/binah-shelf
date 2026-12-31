import { normalizeCameroonPhone, operatorOf } from './cameroon-phone.js';

describe('normalizeCameroonPhone', () => {
  it('spaces, dots, dashes, 00237, 237 and +237 give the same E.164', () => {
    for (const typed of [
      '6 99 12 40 21',
      '699124021',
      '6.99.12.40.21',
      '699-12-40-21',
      '+237 6 99 12 40 21',
      '+237699124021',
      '00237 699 12 40 21',
      '237699124021',
      ' (+237) 699 124 021 ',
    ])
      expect(normalizeCameroonPhone(typed)).toBe('+237699124021');
  });

  it('a landline starting with 2 is a Cameroon number too', () => {
    expect(normalizeCameroonPhone('2 22 23 45 67')).toBe('+237222234567');
  });

  it('refuses another country, a wrong length, a wrong first digit, letters', () => {
    for (const typed of [
      '',
      '   ',
      '+33 6 12 34 56 78',
      '0033612345678',
      '69912402',
      '6991240211',
      '+237 5 99 12 40 21',
      '+237 0 99 12 40 21',
      '6 99 12 40 2a',
      '+237+699124021',
      '6​99124021',
      '６99124021',
    ])
      expect(normalizeCameroonPhone(typed)).toBeNull();
  });

  it('refuses a non-string and an absurdly long input without scanning it', () => {
    expect(normalizeCameroonPhone(undefined as unknown as string)).toBeNull();
    expect(normalizeCameroonPhone('6'.repeat(10_000))).toBeNull();
  });
});

describe('operatorOf (story 08-01): whose number it is, by its first digits', () => {
  it('Orange, MTN, or null for any other: an unknown one is never taken for Orange', () => {
    for (const orange of ['640123456', '641123456', '655123456', '659123456', '686123456', '689123456', '690123456', '699123456']) expect([orange, operatorOf(orange)]).toEqual([orange, 'ORANGE']);
    for (const mtn of ['650123456', '654123456', '671731430', '680123456', '683123456']) expect([mtn, operatorOf(mtn)]).toEqual([mtn, 'MTN']);
    for (const unknown of ['620123456', '660123456', '684123456', '685123456', '222123456', '69012345', '']) expect([unknown, operatorOf(unknown)]).toEqual([unknown, null]);
  });
});

describe('the web form keeps the same rule (packages/shared)', () => {
  // A variable specifier: the API's build never compiles packages/shared.
  const specifier = '@binah/shared';

  it('normalises every case alike', async () => {
    const shared = (await import(specifier)) as { normalizeCameroonPhone: (typed: string) => string | null };
    for (const typed of [
      '6 99 12 40 21',
      '+237 6 99 12 40 21',
      '00237 699 12 40 21',
      '237699124021',
      ' (+237) 699 124 021 ',
      '2 22 23 45 67',
      '+33 6 12 34 56 78',
      '69912402',
      '+237 5 99 12 40 21',
      '６99124021',
      '6​99124021',
      '',
    ])
      expect([typed, shared.normalizeCameroonPhone(typed)]).toEqual([typed, normalizeCameroonPhone(typed)]);
  }, 20_000);

  it('names the same operator for every prefix', async () => {
    const shared = (await import(specifier)) as { operatorOf: (msisdn: string) => string | null };
    for (let prefix = 600; prefix < 700; prefix++) expect([prefix, shared.operatorOf(`${prefix}123456`)]).toEqual([prefix, operatorOf(`${prefix}123456`)]);
  }, 20_000);
});
