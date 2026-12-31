import { dialCodeOf, dialOf, dialUntilOf } from './dial-code.js';

const CODE = '#150*47*123456#';
const link = (code: string) => `tel:${code.replaceAll('#', '%23')}`;

describe('the code a reader dials with Orange (story 08-02): shown only when it is safe', () => {
  const shown: Array<[string, unknown, unknown, string]> = [
    ['the code as given', CODE, undefined, CODE],
    ['both, saying the same', CODE, link(CODE), CODE],
    ['spaces removed', ' #150 *47*123456 # ', undefined, CODE],
    ['only the link, percent-decoded once', undefined, link(CODE), CODE],
    ['only the link, `#` written as is', null, `TEL:${CODE}`, CODE],
    ['starting with a star', '*150*1#', '', '*150*1#'],
    ['a link we cannot read beside a readable code', CODE, 'https://example.test', CODE],
  ];
  it.each(shown)('%s', (_name, ussd, tel, code) => {
    expect(dialCodeOf(ussd, tel)).toBe(code);
  });

  const none: Array<[string, unknown, unknown]> = [
    ['nothing', undefined, undefined],
    ['another character', '#150*47*abc#', link(CODE)],
    ['a phone number, no `*` or `#` first', '690123456#', undefined],
    ['no `#` at the end', '#150*47', undefined],
    ['too long', `#${'1'.repeat(63)}#`, undefined],
    ['not a string', 15047, undefined],
    ['a sentence', 'Composez #150*47#', link(CODE)],
    ['the two disagree', CODE, link('#150*47*999999#')],
    ['a link that is not `tel:`', undefined, `javascript:alert(1)//${CODE}`],
    ['a link that cannot be decoded', undefined, 'tel:%E0%A4%A'],
    ['encoded twice', undefined, 'tel:%2523150%2523'],
    ['a line break inside the link', undefined, 'tel:%23150%0A%23'],
    ['a phone service registration (`**`)', '**21*690000000#', undefined],
    ['a phone service erasure (`##`)', '##002#', undefined],
    ['a phone service question (`*#`)', undefined, 'tel:*%2321%23'],
  ];
  it.each(none)('%s: no code', (_name, ussd, tel) => {
    expect(dialCodeOf(ussd, tel)).toBeNull();
  });
});

const at = (seconds: number) => new Date(Date.UTC(2026, 11, 30, 10, 0, 0) + seconds * 1000);

describe('the time to dial', () => {
  it('counts from the operation’s creation, and ends 1 minute before the reservation at the latest', () => {
    expect(dialUntilOf(at(0), 180, at(900))).toEqual(at(180));
    expect(dialUntilOf(at(0), 90, at(900))).toEqual(at(90));
    expect(dialUntilOf(at(0), 180, at(150))).toEqual(at(90));
    expect(dialUntilOf(at(0), 180, at(240))).toEqual(at(180));
  });

  const operation = { state: 'ACCEPTED' as const, dialCode: CODE, dialUntil: at(180) };

  it('is asking until the provider answered', () => {
    expect(dialOf({ state: 'SENDING', dialCode: null, dialUntil: null }, at(5))).toEqual({ step: 'ASKING', code: null, secondsLeft: null });
  });

  it('open: the code and the whole seconds left; over at its end, with no code', () => {
    expect(dialOf(operation, at(0))).toEqual({ step: 'OPEN', code: CODE, secondsLeft: 180 });
    expect(dialOf({ ...operation, state: 'PENDING' }, at(100.4))).toEqual({ step: 'OPEN', code: CODE, secondsLeft: 79 });
    for (const later of [179.5, 180, 600]) expect(dialOf(operation, at(later))).toEqual({ step: 'OVER', code: null, secondsLeft: null });
  });

  it('none when no code was usable', () => {
    expect(dialOf({ state: 'PENDING', dialCode: null, dialUntil: null }, at(5))).toEqual({ step: 'NONE', code: null, secondsLeft: null });
  });

  it('nothing for an operation that is not waiting for the reader', () => {
    for (const state of ['UNKNOWN', 'SUCCEEDED', 'CANCELLED', 'REQUIRES_REVIEW'] as const) expect(dialOf({ ...operation, state }, at(5))).toBeNull();
  });
});
