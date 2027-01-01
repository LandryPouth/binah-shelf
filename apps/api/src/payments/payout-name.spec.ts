import { holderMatches, nameReview } from './payout-name.js';

describe('holderMatches (story 08-05): is the number’s holder the account’s owner?', () => {
  it.each([
    ['Marie Ngono', 'NGONO MARIE'],
    ['Hélène Mbarga', 'MBARGA HELENE'],
    ['Jean-Paul Éto’o', 'ETO O JEAN PAUL'],
    ['Marie Ngono', 'NGONO MARIE CLAIRE'],
    ['Marie Claire Ngono', 'Mme NGONO MARIE CLAIRE'],
    ['  marie   NGONO ', 'ngono marie'],
    ['Ngono', 'NGONO'],
  ])('%s is %s', (account, holder) => {
    expect(holderMatches(account, holder)).toBe(true);
  });

  it.each([
    ['Brice Mballa', 'NGONO MARIE'],
    ['Paul Ngono', 'NGONO MARIE'],
    ['Marie', 'NGONO MARIE'],
    ['Marie Ngono', 'NGONO'],
    ['Marie Marie', 'NGONO MARIE'],
    ['', 'NGONO MARIE'],
    ['Marie Ngono', ''],
    ['', ''],
    ['...', '???'],
  ])('%s is not %s', (account, holder) => {
    expect(holderMatches(account, holder)).toBe(false);
  });
});

/** Review round 1, P1-1: the holder against the name recorded at approval, never the account's alone. */
describe('nameReview: may the shop’s « Oui » be enough?', () => {
  it.each([
    ['Marie Ngono', 'Marie Ngono', 'NGONO MARIE', null],
    ['NGONO marie', 'Marie Ngono', 'NGONO MARIE', null],
    ['Paul Mbarga', 'Marie Ngono', 'MBARGA PAUL', 'NAME_CHANGED'],
    ['Marie Ngono Fils', 'Marie Ngono', 'NGONO MARIE', 'NAME_CHANGED'],
    ['Marie Ngono', 'Marie Ngono', 'MBARGA PAUL', 'NAME_MISMATCH'],
    ['Marie Ngono', null, 'NGONO MARIE', 'NAME_MISMATCH'],
    [null, 'Marie Ngono', 'NGONO MARIE', 'NAME_MISMATCH'],
  ])('account %s, recorded %s, holder %s → %s', (account, approved, holder, reason) => {
    expect(nameReview(account, approved, holder)).toBe(reason);
  });
});
