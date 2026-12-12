import { buyerLabel } from './seller-orders.service.js';

describe('buyerLabel (story 07-06): the first name and an initial, no more', () => {
  it('« Joël T. » from a full name', () => {
    expect(buyerLabel('Joël Tchoumi')).toBe('Joël T.');
    expect(buyerLabel('  Aïcha   Ndongo  Mballa ')).toBe('Aïcha M.');
    expect(buyerLabel('élodie ébodé')).toBe('élodie É.');
  });

  it('one word stays as it is; nothing stays nothing', () => {
    expect(buyerLabel('Carine')).toBe('Carine');
    expect(buyerLabel('   ')).toBe('');
  });
});
