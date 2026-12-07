import { hasStock } from '../catalog/public/index.js';
import type { ListingStatus } from '../generated/prisma/enums.js';
import { deletable, SHOWN_STATUSES, shownStatus } from './listing-status.js';

/** A copy as « Mes livres » reads it (story 05-02: with its held count, which its state ignores). */
const row = (status: ListingStatus, quantity: number, reservedQuantity: number) => ({ status, quantity, reservedQuantity });

describe('shownStatus (story 04-06; 04-08: no review of book sheets)', () => {
  it('names every status of « Mes livres »', () => {
    expect(shownStatus(row('DRAFT', 1, 0))).toBe('DRAFT');
    expect(shownStatus(row('PUBLISHED', 2, 0))).toBe('ONLINE');
    expect(shownStatus(row('PUBLISHED', 0, 0))).toBe('SOLD_OUT');
    expect(shownStatus(row('WITHDRAWN', 1, 0))).toBe('WITHDRAWN');
    expect(shownStatus(row('WITHDRAWN', 0, 0))).toBe('WITHDRAWN');
  });

  it('the seller reads stock on hand: a copy fully held for a checkout stays online, as on the board (story 05-02, review P2-1)', () => {
    expect(shownStatus(row('PUBLISHED', 1, 1))).toBe('ONLINE');
    expect(shownStatus(row('PUBLISHED', 2, 1))).toBe('ONLINE');
    expect(shownStatus(row('PUBLISHED', 0, 0))).toBe('SOLD_OUT');
  });

  it('readers read available stock: a copy fully held is out of stock for them (hasStock, the twin of IN_STOCK)', () => {
    expect(hasStock({ quantity: 1, reservedQuantity: 1 })).toBe(false);
    expect(hasStock({ quantity: 2, reservedQuantity: 1 })).toBe(true);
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
