import { deletable, SHOWN_STATUSES, shownStatus } from './listing-status.js';

describe('shownStatus (story 04-06; 04-08: no review of book sheets)', () => {
  it('names every status of « Mes livres »', () => {
    expect(shownStatus({ status: 'DRAFT', quantity: 1, reservedQuantity: 0 })).toBe('DRAFT');
    expect(shownStatus({ status: 'PUBLISHED', quantity: 2, reservedQuantity: 0 })).toBe('ONLINE');
    expect(shownStatus({ status: 'PUBLISHED', quantity: 0, reservedQuantity: 0 })).toBe('SOLD_OUT');
    expect(shownStatus({ status: 'WITHDRAWN', quantity: 1, reservedQuantity: 0 })).toBe('WITHDRAWN');
    expect(shownStatus({ status: 'WITHDRAWN', quantity: 0, reservedQuantity: 0 })).toBe('WITHDRAWN');
  });

  it('a copy fully held for a checkout is sold out, one with a copy left is online (story 05-02)', () => {
    expect(shownStatus({ status: 'PUBLISHED', quantity: 1, reservedQuantity: 1 })).toBe('SOLD_OUT');
    expect(shownStatus({ status: 'PUBLISHED', quantity: 2, reservedQuantity: 1 })).toBe('ONLINE');
  });

  it('no status names a pending or refused book sheet (story 04-08)', () => {
    expect(SHOWN_STATUSES).toEqual(['DRAFT', 'ONLINE', 'SOLD_OUT', 'WITHDRAWN']);
  });

  it('only a draft never published is deletable', () => {
    expect(deletable({ status: 'DRAFT', publishedAt: null })).toBe(true);
    expect(deletable({ status: 'DRAFT', publishedAt: new Date() })).toBe(false);
    expect(deletable({ status: 'WITHDRAWN', publishedAt: new Date() })).toBe(false);
    expect(deletable({ status: 'PUBLISHED', publishedAt: new Date() })).toBe(false);
  });
});
