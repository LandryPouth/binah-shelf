import { checkPlainText, type TextGuardReason } from './text-guard.js';

// A variable specifier: the API's build never compiles packages/shared.
const specifier = '@binah/shared';
const { TEXT_GUARD_CASES } = (await import(specifier)) as {
  TEXT_GUARD_CASES: ReadonlyArray<readonly [string, TextGuardReason | 'ok']>;
};

describe('checkPlainText', () => {
  describe('shared cases (TEXT_GUARD_CASES of @binah/shared, also run by the web)', () => {
    for (const [input, expected] of TEXT_GUARD_CASES) {
      it(`${JSON.stringify(input)} → ${expected}`, () => {
        const result = checkPlainText(input, { max: 600, multiline: true });
        if (expected === 'ok') expect(result.ok).toBe(true);
        else expect(result).toEqual({ ok: false, reason: expected });
      });
    }
  });

  it('isbn, years, pages, prices: the numbers a book is described with stay accepted', () => {
    expect(checkPlainText('ISBN 978-2-07-036822-8, 2e édition 2019, 352 pages, 12 000 F', { max: 500 })).toEqual({
      ok: true,
      value: 'ISBN 978-2-07-036822-8, 2e édition 2019, 352 pages, 12 000 F',
    });
    expect(checkPlainText('ISBN 2-07-036822-X', { max: 500 }).ok).toBe(true);
    expect(checkPlainText('Tome 12, 2019, 352 pages', { max: 500 }).ok).toBe(true);
  });

  it('an ISBN with a wrong check digit is no shelter for a phone number', () => {
    expect(checkPlainText('978-2-07-036822-9', { max: 500 })).toEqual({ ok: false, reason: 'phone' });
    expect(checkPlainText('ISBN 699123456 appelez', { max: 500 })).toEqual({ ok: false, reason: 'phone' });
  });

  it('reasons are distinct, in the order html, email, link, phone', () => {
    expect(checkPlainText('<b>6 99 12 34 56</b>', { max: 600 })).toEqual({ ok: false, reason: 'html' });
    expect(checkPlainText('a@b.cm 6 99 12 34 56', { max: 600 })).toEqual({ ok: false, reason: 'email' });
    expect(checkPlainText('www.x.cm 6 99 12 34 56', { max: 600 })).toEqual({ ok: false, reason: 'link' });
  });

  it('tooLong: counted after trimming, in code points', () => {
    expect(checkPlainText(`  ${'a'.repeat(90)}  `, { max: 90 }).ok).toBe(true);
    expect(checkPlainText('a'.repeat(91), { max: 90 })).toEqual({ ok: false, reason: 'tooLong' });
    expect(checkPlainText('📚'.repeat(90), { max: 90 }).ok).toBe(true);
  });

  it('newlines: kept in multiline, flattened otherwise; a number split over two lines is still seen', () => {
    expect(checkPlainText('a\nb', { max: 10, multiline: true })).toEqual({ ok: true, value: 'a\nb' });
    expect(checkPlainText('a\nb', { max: 10 })).toEqual({ ok: true, value: 'a b' });
    expect(checkPlainText('appelez le 6 99\n12 34 56', { max: 600, multiline: true })).toEqual({ ok: false, reason: 'phone' });
  });
});
