import { holderMatches } from './payout-name.js';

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
