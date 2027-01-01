import { normalise, type ProviderRoute } from './normalise.js';

/*
 * Gap G8 (epic 08): MMGate answers HTTP 200 for everything, its codes overlap from one route to the
 * next (`ETAT 400` is « corps invalide » on a collection, `ETATO 400` is « réussie » on a status), and
 * `ETAT` may come as a string. Every body of `docs/plans/payment-mmgate.md` §4.1 (documented) and
 * §4.2 (probed on 14/12/2026, no money moved) is read here, by route.
 */
const cases: Array<[string, ProviderRoute, unknown, ReturnType<typeof normalise>]> = [
  // §4.1 POST /v2/collections
  ['collection inserted', 'collect', { IDOPER: 'OP123', CDPRT: 'DND886', EXPO: '671731432', MONT: 14000, ETAT: 200, partner_ref: 'x', api: 'v2' }, { kind: 'accepted', idoper: 'OP123' }],
  ['collection inserted, ETAT as a string', 'collect', { IDOPER: 'OP124', ETAT: '200' }, { kind: 'accepted', idoper: 'OP124' }],
  ['collection inserted, numeric IDOPER', 'collect', { IDOPER: 98765, ETAT: 200 }, { kind: 'accepted', idoper: '98765' }],
  ['collection 200 without IDOPER', 'collect', { ETAT: 200 }, { kind: 'unknown', raw: { route: 'collect', etat: 200, codeInterpretation: null } }],
  ['collection: send failure 201, nothing inserted: the phone was never asked', 'collect', { ETAT: 201 }, { kind: 'not_sent' }],
  ['collection: send failure 201 with an IDOPER is followed', 'collect', { ETAT: 201, IDOPER: 'OP125' }, { kind: 'accepted', idoper: 'OP125' }],
  ['collection: identification 202', 'collect', { ETAT: 202 }, { kind: 'bad_number' }],
  ['collection: identification 205', 'collect', { ETAT: '205' }, { kind: 'bad_number' }],
  ['collection: partner 500, no IDOPER: nobody says whether the phone was asked', 'collect', { ETAT: 500 }, { kind: 'unknown', raw: { route: 'collect', etat: 500, codeInterpretation: null } }],
  ['collection: partner 501, the same', 'collect', { ETAT: 501 }, { kind: 'unknown', raw: { route: 'collect', etat: 501, codeInterpretation: null } }],
  // Review 2: an IDOPER is an operation, whatever the code beside it: followed, and reported
  ['collection: 500 with an IDOPER', 'collect', { ETAT: 500, IDOPER: 'OP126' }, { kind: 'accepted', idoper: 'OP126', unexpected: { route: 'collect', etat: 500, codeInterpretation: null } }],
  ['collection: 203 with an IDOPER', 'collect', { ETAT: 203, IDOPER: 'OP127' }, { kind: 'accepted', idoper: 'OP127', unexpected: { route: 'collect', etat: 203, codeInterpretation: null } }],
  ['collection: 600 with an IDOPER', 'collect', { ETAT: 600, IDOPER: 'OP128', codeInterpretation: 'DOUBLON_OPERATION_PROBABLE' }, { kind: 'duplicate', unexpected: { route: 'collect', etat: 600, codeInterpretation: 'DOUBLON_OPERATION_PROBABLE' } }],
  // Review 3: a 600 creates nothing (study §4.1): the IDOPER beside it may be another payer's operation
  ['collection: 600 with an IDOPER and no interpretation', 'collect', { ETAT: '600', IDOPER: 98767 }, { kind: 'duplicate', unexpected: { route: 'collect', etat: 600, codeInterpretation: null } }],
  ['collection: a duplicate named by its interpretation only, with an IDOPER', 'collect', { IDOPER: 'OP130', codeInterpretation: 'DOUBLON_OPERATION_PROBABLE' }, { kind: 'duplicate', unexpected: { route: 'collect', etat: null, codeInterpretation: 'DOUBLON_OPERATION_PROBABLE' } }],
  ['collection: inserted and called a duplicate at once: followed, and reported', 'collect', { ETAT: 200, IDOPER: 'OP131', codeInterpretation: 'DOUBLON_OPERATION_PROBABLE' }, { kind: 'accepted', idoper: 'OP131', unexpected: { route: 'collect', etat: 200, codeInterpretation: 'DOUBLON_OPERATION_PROBABLE' } }],
  // Review 3: a number JSON already rounded names another operation, or none
  ...([200, 203, 500] as const).map((etat): (typeof cases)[number] => [`collection: ${etat} with an IDOPER above 2^53`, 'collect', JSON.parse(`{"ETAT":${etat},"IDOPER":9007199254740993}`), { kind: 'unknown', raw: { route: 'collect', etat, codeInterpretation: null } }]),
  ['collection: the same digits as a string are kept', 'collect', { ETAT: 200, IDOPER: '9007199254740993' }, { kind: 'accepted', idoper: '9007199254740993' }],
  ['collection: the largest exact number is kept', 'collect', { ETAT: 200, IDOPER: 9007199254740991 }, { kind: 'accepted', idoper: '9007199254740991' }],
  ['payout: 301 with an IDOPER above 2^53 is not « nothing sent »', 'disburse', JSON.parse('{"ETAT":301,"IDOPER":9007199254740993}'), { kind: 'unknown', raw: { route: 'disburse', etat: 301, codeInterpretation: null } }],
  ['status: refused, for an IDOPER above 2^53', 'status', JSON.parse('{"ETATO":403,"IDOPER":9007199254740993}'), { kind: 'unknown', raw: { route: 'status', etat: 403, codeInterpretation: null } }],
  ['collection: a code nobody knows with an IDOPER', 'collect', { ETAT: 777, IDOPER: 98766 }, { kind: 'accepted', idoper: '98766', unexpected: { route: 'collect', etat: 777, codeInterpretation: null } }],
  ['collection: no code with an IDOPER', 'collect', { IDOPER: 'OP129' }, { kind: 'accepted', idoper: 'OP129', unexpected: { route: 'collect', etat: null, codeInterpretation: null } }],
  ['collection: zero amount 900 (documented)', 'collect', { ETAT: 900 }, { kind: 'invalid' }],
  ['collection: probable duplicate 600', 'collect', { ETAT: 600, codeInterpretation: 'DOUBLON_OPERATION_PROBABLE', requiresConfirmDuplicate: true }, { kind: 'duplicate' }],
  ['collection: duplicate named only by its interpretation', 'collect', { ETAT: '600', codeInterpretation: 'DOUBLON_OPERATION_PROBABLE' }, { kind: 'duplicate' }],
  ['collection: Orange passive mode is still inserted', 'collect', { IDOPER: 'OP9', ETAT: 200, MODE_ORANGE: 'CLIENT_INITIE', USSD_CLIENT: '#150*50#', TEL_URI: 'tel:%23150*50%23', MONTANT_A_COMPOSER: 14000, CLIENT_VALIDATION_SEC: 180 }, { kind: 'accepted', idoper: 'OP9', orange: { code: '#150*50#', amountXaf: 14_000, validationSec: 180 } }],
  // §4.2: zero amount probed: ETAT 400 V2_BODY_INVALID, not the documented 900
  ['collection: body invalid (probed)', 'collect', { ETAT: 400, codeInterpretation: 'V2_BODY_INVALID', message: 'Champs requis : msisdn (ou expo) et amount' }, { kind: 'invalid' }],

  // §4.1 POST /v2/disbursements
  ['payout inserted', 'disburse', { IDOPER: 'OP200', CDPRT: 'DND886', BENO: '699000000', MONT: 5000, ETAT: 300, api: 'v2' }, { kind: 'accepted', idoper: 'OP200' }],
  ['payout: send failure 301', 'disburse', { ETAT: 301 }, { kind: 'not_sent' }],
  ['payout: send failure 301 with an IDOPER is followed', 'disburse', { ETAT: 301, IDOPER: 'OP201' }, { kind: 'accepted', idoper: 'OP201' }],
  ['payout: identification 302', 'disburse', { ETAT: 302 }, { kind: 'identification' }],
  ['payout: identification 304', 'disburse', { ETAT: 304 }, { kind: 'identification' }],
  ['payout: identification 306', 'disburse', { ETAT: 306 }, { kind: 'identification' }],
  ['payout: user ceiling 305', 'disburse', { ETAT: 305 }, { kind: 'ceiling' }],
  ['payout: partner balance 307', 'disburse', { ETAT: 307 }, { kind: 'balance' }],
  ['payout: invalid number 310', 'disburse', { ETAT: 310 }, { kind: 'bad_number' }],
  ['payout: modem liquidity 311', 'disburse', { ETAT: 311, capaciteMaxUneOperation: 25000 }, { kind: 'modem_liquidity', max: 25000 }],
  ['payout: modem liquidity 311, capacity as a string', 'disburse', { ETAT: '311', capaciteMaxUneOperation: '12500' }, { kind: 'modem_liquidity', max: 12500 }],
  ['payout: modem liquidity 311 without capacity', 'disburse', { ETAT: 311 }, { kind: 'modem_liquidity', max: null }],
  ['payout: duplicate 600', 'disburse', { ETAT: 600, codeInterpretation: 'DOUBLON_OPERATION_PROBABLE' }, { kind: 'duplicate' }],
  ['payout: partner 500', 'disburse', { ETAT: 500 }, { kind: 'unknown', raw: { route: 'disburse', etat: 500, codeInterpretation: null } }],
  ['payout: zero amount 900', 'disburse', { ETAT: 900 }, { kind: 'invalid' }],
  ['payout: body invalid (probed)', 'disburse', { ETAT: 400, codeInterpretation: 'V2_BODY_INVALID' }, { kind: 'invalid' }],
  ['payout 300 without IDOPER', 'disburse', { ETAT: 300 }, { kind: 'unknown', raw: { route: 'disburse', etat: 300, codeInterpretation: null } }],
  // Story 08-14: a payout's money may have left. An IDOPER beside any code but 600 is followed.
  ['payout: identification 303', 'disburse', { ETAT: 303 }, { kind: 'identification' }],
  ['payout: partner 501, the money may have left', 'disburse', { ETAT: '501' }, { kind: 'unknown', raw: { route: 'disburse', etat: 501, codeInterpretation: null } }],
  ['payout: 300 with a blank IDOPER', 'disburse', { ETAT: 300, IDOPER: '  ' }, { kind: 'unknown', raw: { route: 'disburse', etat: 300, codeInterpretation: null } }],
  ...([302, 305, 307, 308, 310, 311, 500, 501, 900, 777] as const).map((etat): (typeof cases)[number] => [`payout: ${etat} with an IDOPER is followed, and reported`, 'disburse', { ETAT: etat, IDOPER: 'OP202' }, { kind: 'accepted', idoper: 'OP202', unexpected: { route: 'disburse', etat, codeInterpretation: null } }]),
  ['payout: no code with an IDOPER', 'disburse', { IDOPER: 'OP203' }, { kind: 'accepted', idoper: 'OP203', unexpected: { route: 'disburse', etat: null, codeInterpretation: null } }],
  ['payout: a token error naming an IDOPER is followed', 'disburse', { ETAT: 309, codeInterpretation: 'V2_TOKEN_INVALID', IDOPER: 'OP204' }, { kind: 'accepted', idoper: 'OP204', unexpected: { route: 'disburse', etat: 309, codeInterpretation: 'V2_TOKEN_INVALID' } }],
  // MMGate numbers no operation 0: on a payout, nobody knows what it names.
  ...([0, '0', '000'] as const).flatMap((zero) => ([300, 305, 310, 311, 600] as const).map((etat): (typeof cases)[number] => [`payout: ${etat} with IDOPER ${JSON.stringify(zero)} is no operation, and not « nothing sent »`, 'disburse', { ETAT: etat, IDOPER: zero }, { kind: 'unknown', raw: { route: 'disburse', etat, codeInterpretation: null } }])),
  ['payout: 600 with an IDOPER', 'disburse', { ETAT: 600, IDOPER: 'OP205' }, { kind: 'duplicate', unexpected: { route: 'disburse', etat: 600, codeInterpretation: null } }],
  ['payout: 300 called a duplicate, with an IDOPER, is followed', 'disburse', { ETAT: 300, IDOPER: 'OP206', codeInterpretation: 'DOUBLON_OPERATION_PROBABLE' }, { kind: 'accepted', idoper: 'OP206', unexpected: { route: 'disburse', etat: 300, codeInterpretation: 'DOUBLON_OPERATION_PROBABLE' } }],
  ...([300, 301, 305, 311, 500] as const).map((etat): (typeof cases)[number] => [`payout: ${etat} called a duplicate, without an IDOPER, is never sent again`, 'disburse', { ETAT: etat, codeInterpretation: 'DOUBLON_OPERATION_PROBABLE' }, { kind: 'unknown', raw: { route: 'disburse', etat, codeInterpretation: 'DOUBLON_OPERATION_PROBABLE' } }]),
  ['payout: a duplicate named only by its interpretation', 'disburse', { codeInterpretation: 'DOUBLON_OPERATION_PROBABLE' }, { kind: 'duplicate' }],
  ['payout: an error called a duplicate, with an IDOPER, is nobody’s', 'disburse', { ETAT: 500, IDOPER: 'OP207', codeInterpretation: 'DOUBLON_OPERATION_PROBABLE' }, { kind: 'duplicate', unexpected: { route: 'disburse', etat: 500, codeInterpretation: 'DOUBLON_OPERATION_PROBABLE' } }],
  ['balance: partner 500 is still ours to fix', 'balance', { ETAT: 500 }, { kind: 'auth' }],

  // §4.1 GET /v2/transactions/{IDOPER}: the code is in ETATO
  ['status: paid 400', 'status', { IDOPER: 'OP123', ETATO: 400 }, { kind: 'succeeded' }],
  ['status: paid, ETATO as a string', 'status', { IDOPER: 'OP123', ETATO: '400' }, { kind: 'succeeded' }],
  ['status: paying 401', 'status', { IDOPER: 'OP123', ETATO: 401 }, { kind: 'pending' }],
  ['status: awaiting validation 402', 'status', { IDOPER: 'OP123', ETATO: 402 }, { kind: 'pending' }],
  ['status: cancelled 403', 'status', { IDOPER: 'OP123', ETATO: 403 }, { kind: 'cancelled' }],
  ['status: does not exist 404 (ETATO)', 'status', { IDOPER: 'OP123', ETATO: 404 }, { kind: 'not_found' }],
  // §4.2 probed: an unknown id answers in ETAT, not ETATO
  ['status: unknown id (probed, ETAT)', 'status', { ETAT: 404, message: 'Transaction inexistante' }, { kind: 'not_found' }],
  ['status: no id (probed)', 'status', { ETAT: 400, codeInterpretation: 'V2_IDOPER_REQUIRED' }, { kind: 'invalid' }],
  // ETAT 400 on a status route is never « paid »: only ETATO 400 is
  ['status: a bare ETAT 400 is not success', 'status', { ETAT: 400 }, { kind: 'invalid' }],
  ['status: unknown ETATO', 'status', { ETATO: 499 }, { kind: 'unknown', raw: { route: 'status', etat: 499, codeInterpretation: null } }],

  // §4.1 GET /v2/balance (probed: SOLDE 0)
  ['balance read (probed)', 'balance', { ETAT: 200, CDPRT: 'DND886', SOLDE: 0, api: 'v2' }, { kind: 'solde', amount: 0 }],
  ['balance read with decimals (documented)', 'balance', { ETAT: 200, SOLDE: 125000.5 }, { kind: 'solde', amount: 125000.5 }],
  ['balance read, SOLDE as a string', 'balance', { ETAT: '200', SOLDE: '3000' }, { kind: 'solde', amount: 3000 }],
  ['balance without SOLDE', 'balance', { ETAT: 200 }, { kind: 'unknown', raw: { route: 'balance', etat: 200, codeInterpretation: null } }],

  // §4.2 probed, every route: token missing or wrong
  ['no token (probed)', 'balance', { ETAT: 308, codeInterpretation: 'V2_TOKEN_REQUIRED' }, { kind: 'auth' }],
  ['wrong token (probed)', 'balance', { ETAT: 309, codeInterpretation: 'V2_TOKEN_INVALID' }, { kind: 'auth' }],
  ['wrong token on a collection', 'collect', { ETAT: 309 }, { kind: 'auth' }],
  ['wrong token on a status', 'status', { ETAT: 309, codeInterpretation: 'V2_TOKEN_INVALID' }, { kind: 'auth' }],
  ['unknown route (probed)', 'collect', { ETAT: 404, codeInterpretation: 'V2_ROUTE_UNKNOWN', routes: ['a'] }, { kind: 'unknown', raw: { route: 'collect', etat: 404, codeInterpretation: 'V2_ROUTE_UNKNOWN' } }],

  // Decimal digits only: `Number` reads each of these as 400 or 200
  ...['0x190', '4e2', '0b110010000', '400.0', '+400'].map((code): (typeof cases)[number] => [`status: ${code} is not 400`, 'status', { IDOPER: 'OP123', ETATO: code }, { kind: 'unknown', raw: { route: 'status', etat: null, codeInterpretation: null } }]),
  ['collection: 0xc8 is not 200', 'collect', { ETAT: '0xc8' }, { kind: 'unknown', raw: { route: 'collect', etat: null, codeInterpretation: null } }],
  ['collection: 0xc8 with an IDOPER is no expected code', 'collect', { IDOPER: 'OP1', ETAT: '0xc8' }, { kind: 'accepted', idoper: 'OP1', unexpected: { route: 'collect', etat: null, codeInterpretation: null } }],

  // Whatever else: unknown, never success
  ['not an object', 'status', 'OK', { kind: 'unknown', raw: { route: 'status', etat: null, codeInterpretation: null } }],
  ['null', 'collect', null, { kind: 'unknown', raw: { route: 'collect', etat: null, codeInterpretation: null } }],
  ['ETAT not a number', 'collect', { ETAT: 'deux cents' }, { kind: 'unknown', raw: { route: 'collect', etat: null, codeInterpretation: null } }],
  ['an unknown collection code', 'collect', { ETAT: 777 }, { kind: 'unknown', raw: { route: 'collect', etat: 777, codeInterpretation: null } }],
  ['an empty IDOPER is no IDOPER', 'collect', { ETAT: 200, IDOPER: '  ' }, { kind: 'unknown', raw: { route: 'collect', etat: 200, codeInterpretation: null } }],
];

describe('normalise (gap G8): one typed reading of every MMGate answer', () => {
  it.each(cases)('%s', (_name, route, body, expected) => {
    expect(normalise(route, body)).toEqual(expected);
  });

  it('a status is read for the operation asked only: another IDOPER is unknown, « réussie » naming none too', () => {
    const elsewhere = { kind: 'unknown', raw: { route: 'status', etat: 400, codeInterpretation: null } };
    expect(normalise('status', { IDOPER: 'OP123', ETATO: 400 }, 'OP123')).toEqual({ kind: 'succeeded' });
    expect(normalise('status', { IDOPER: 98765, ETATO: 400 }, '98765')).toEqual({ kind: 'succeeded' });
    expect(normalise('status', { IDOPER: 'OP999', ETATO: 400 }, 'OP123')).toEqual(elsewhere);
    expect(normalise('status', { ETATO: 400 }, 'OP123')).toEqual(elsewhere);
    expect(normalise('status', { IDOPER: 'OP999', ETATO: 403 }, 'OP123')).toMatchObject({ kind: 'unknown' });
    expect(normalise('status', { ETATO: 402 }, 'OP123')).toEqual({ kind: 'pending' });
  });

  it('a « refused » naming no operation says so: a payout does not take it as final (story 08-14)', () => {
    expect(normalise('status', { ETATO: 403 }, 'OP123')).toEqual({ kind: 'cancelled', unnamed: true });
    expect(normalise('status', { IDOPER: 'OP123', ETATO: 403 }, 'OP123')).toEqual({ kind: 'cancelled' });
  });

  it.each([305, 307, 310, 311, 302])('a payout’s %i beside an IDOPER nobody can read is not « nothing sent » (story 08-14)', (etat) => {
    for (const IDOPER of [{ id: 'OP9' }, ['OP9'], true])
      expect(normalise('disburse', { ETAT: etat, IDOPER })).toEqual({ kind: 'unknown', raw: { route: 'disburse', etat, codeInterpretation: null } });
    // An absent one is still absent, and a collection reads as before.
    expect(normalise('disburse', { ETAT: etat, IDOPER: null }).kind).not.toBe('unknown');
    expect(normalise('collect', { ETAT: 203, IDOPER: { id: 'OP9' } })).toEqual({ kind: 'bad_number' });
  });

  it('a payout’s answer is compared with what was asked, and keeps neither (story 08-14)', () => {
    const sent = { msisdn: '671731400', amountXaf: 14_000 };
    const read = (more: Record<string, unknown>) => normalise('disburse', { ETAT: 300, IDOPER: 'OP9', ...more }, undefined, sent);
    const same = { kind: 'accepted', idoper: 'OP9' };
    for (const more of [{}, { MONT: 14_000, BENO: '671731400' }, { MONT: '14000', BENO: '237671731400' }, { MONT: '14000.00', BENO: '+237 671 73 14 00' }, { MONT: null, BENO: '' }, { BENO: 671731400 }]) expect(read(more), JSON.stringify(more)).toEqual(same);
    for (const MONT of [13_999, 140_000, 'a lot', 0]) expect(read({ MONT }), String(MONT)).toEqual({ ...same, mismatch: 'amount' });
    for (const BENO of ['671731401', '23767173140', '*****1400', 'x671731400']) expect(read({ BENO }), BENO).toEqual({ ...same, mismatch: 'recipient' });
    expect(read({ MONT: 1, BENO: '699999999' })).toEqual({ ...same, mismatch: 'both' });
  });

  it('keeps nothing of an unknown body but the route, the code and its interpretation', () => {
    const body = { ETAT: 777, EXPO: '671731432', token: 'never', codeInterpretation: 'SOMETHING_NEW' };
    const raw = { route: 'collect', etat: 777, codeInterpretation: 'SOMETHING_NEW' };
    expect(normalise('collect', body)).toEqual({ kind: 'unknown', raw });
    expect(normalise('collect', { ...body, IDOPER: 'OP' })).toEqual({ kind: 'accepted', idoper: 'OP', unexpected: raw });
  });

  it('never reads an interpretation that is not a code constant', () => {
    const read = normalise('collect', { ETAT: 777, codeInterpretation: 'Aïcha 671731432' });
    expect(read).toEqual({ kind: 'unknown', raw: { route: 'collect', etat: 777, codeInterpretation: null } });
  });
});

describe('an Orange answer in passive mode (story 08-02)', () => {
  const orange = {
    IDOPER: 'OP7',
    ETAT: 200,
    MONT: 14_000,
    MODE_ORANGE: 'CLIENT_INITIE',
    USSD_CLIENT: '#150*47*123456#',
    TEL_URI: 'tel:%23150*47*123456%23',
    MONTANT_A_COMPOSER: 14_000,
    CLIENT_VALIDATION_SEC: 180,
  };
  const read = (over: Record<string, unknown> = {}) => normalise('collect', { ...orange, ...over });
  const code = '#150*47*123456#';

  it('gives the code, the amount to type and the seconds, beside the IDOPER', () => {
    expect(read()).toEqual({ kind: 'accepted', idoper: 'OP7', orange: { code, amountXaf: 14_000, validationSec: 180 } });
    expect(read({ MONTANT_A_COMPOSER: '14000', CLIENT_VALIDATION_SEC: '120' })).toMatchObject({ orange: { amountXaf: 14_000, validationSec: 120 } });
  });

  it.each(['MODE_ORANGE', 'USSD_CLIENT', 'TEL_URI'])('%s alone makes it an Orange answer', (field) => {
    expect(normalise('collect', { IDOPER: 'OP7', ETAT: 200, [field]: orange[field as keyof typeof orange] })).toHaveProperty('orange');
  });

  it('an answer without them, or with them empty, is not one', () => {
    expect(normalise('collect', { IDOPER: 'OP7', ETAT: 200, MONTANT_A_COMPOSER: 14_000, CLIENT_VALIDATION_SEC: 180 })).toEqual({ kind: 'accepted', idoper: 'OP7' });
    expect(normalise('collect', { IDOPER: 'OP7', ETAT: 200, MODE_ORANGE: null, USSD_CLIENT: '', TEL_URI: false })).toEqual({ kind: 'accepted', idoper: 'OP7' });
  });

  it('a mode that is not the documented one is not an Orange answer when no code field comes with it', () => {
    for (const MODE_ORANGE of ['NON', 0, true, 'client_initie']) expect(normalise('collect', { IDOPER: 'OP7', ETAT: 200, MODE_ORANGE })).toEqual({ kind: 'accepted', idoper: 'OP7' });
    expect(read({ MODE_ORANGE: 'NON' })).toMatchObject({ orange: { code } });
  });

  it.each([
    ['missing', undefined, 180],
    ['empty', '', 180],
    ['longer than 3 minutes', 900, 180],
    ['a decimal, floored', 90.5, 90],
    ['a decimal in a string, floored', '90.9', 90],
  ])('the seconds %s: %s gives %s', (_name, value, expected) => {
    expect(read({ CLIENT_VALIDATION_SEC: value })).toMatchObject({ orange: { code, validationSec: expected } });
  });

  it.each(['soon', '90 s', 0, -5, 0.5, {}])('the seconds %j cannot be read: no code, never more time than the provider gave', (value) => {
    expect(read({ CLIENT_VALIDATION_SEC: value })).toMatchObject({ orange: { code: null } });
  });

  it('a code or an amount we cannot read is null', () => {
    expect(read({ USSD_CLIENT: '#150*x#' })).toMatchObject({ orange: { code: null } });
    expect(read({ TEL_URI: 'tel:%23999%23' })).toMatchObject({ orange: { code: null } });
    expect(read({ MONTANT_A_COMPOSER: undefined })).toMatchObject({ orange: { amountXaf: null } });
    expect(read({ MONTANT_A_COMPOSER: '0x36b0' })).toMatchObject({ orange: { amountXaf: null } });
  });

  it('an IDOPER under another code than 200 gives no code: it may be another operation’s', () => {
    expect(read({ ETAT: 500 })).toMatchObject({ kind: 'accepted', idoper: 'OP7', unexpected: { etat: 500 }, orange: { code: null } });
  });

  it('« send failed » (201) with an IDOPER is followed, with no code to dial', () => {
    for (const ETAT of [201, '201']) expect(read({ ETAT })).toEqual({ kind: 'accepted', idoper: 'OP7', orange: { code: null, amountXaf: 14_000, validationSec: 180 } });
  });

  it('a duplicate or a failure carries no code', () => {
    expect(read({ ETAT: 600 })).not.toHaveProperty('orange');
    expect(normalise('collect', { ...orange, IDOPER: undefined, ETAT: 202 })).toEqual({ kind: 'bad_number' });
  });
});
