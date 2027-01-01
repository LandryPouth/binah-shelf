import { DisbursementBook } from './disbursement-book.js';

describe('the reports remembered as on their way (story 08-14)', () => {
  it('1 000 at most: past it, the oldest is forgotten and may be captured once more', () => {
    const none = null as never;
    const book = new DisbursementBook(none, none, none, none, none);
    const toCapture = (key: string) => book['toCapture'](key, new Date(0));
    for (let report = 0; report <= 1_000; report++) toCapture(`report ${report}`);
    expect(toCapture('report 1')).toBe(false);
    expect(toCapture('report 0')).toBe(true);
  });
});
