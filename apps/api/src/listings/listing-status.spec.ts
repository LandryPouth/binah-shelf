import { deletable, shownStatus } from './listing-status.js';

const approved = { edition: 'APPROVED', work: 'APPROVED' } as const;

describe('shownStatus (story 04-06)', () => {
  it('names every status of « Mes livres »', () => {
    expect(shownStatus({ status: 'DRAFT', quantity: 1 }, approved)).toBe('DRAFT');
    expect(shownStatus({ status: 'PUBLISHED', quantity: 1 }, { edition: 'PENDING_REVIEW', work: 'APPROVED' })).toBe('WAITING_REVIEW');
    expect(shownStatus({ status: 'PUBLISHED', quantity: 1 }, { edition: 'APPROVED', work: 'PENDING_REVIEW' })).toBe('WAITING_REVIEW');
    expect(shownStatus({ status: 'PUBLISHED', quantity: 2 }, approved)).toBe('ONLINE');
    expect(shownStatus({ status: 'PUBLISHED', quantity: 0 }, approved)).toBe('SOLD_OUT');
    expect(shownStatus({ status: 'WITHDRAWN', quantity: 1 }, approved)).toBe('WITHDRAWN');
    expect(shownStatus({ status: 'DRAFT', quantity: 1 }, { edition: 'REFUSED', work: 'REFUSED' })).toBe('REFUSED');
  });

  it('a draft on a pending reference is a draft; a withdrawn copy of a refused one stays withdrawn', () => {
    expect(shownStatus({ status: 'DRAFT', quantity: 1 }, { edition: 'PENDING_REVIEW', work: 'PENDING_REVIEW' })).toBe('DRAFT');
    expect(shownStatus({ status: 'WITHDRAWN', quantity: 1 }, { edition: 'REFUSED', work: 'APPROVED' })).toBe('WITHDRAWN');
  });

  it('only a draft never published is deletable', () => {
    expect(deletable({ status: 'DRAFT', publishedAt: null })).toBe(true);
    expect(deletable({ status: 'DRAFT', publishedAt: new Date() })).toBe(false);
    expect(deletable({ status: 'WITHDRAWN', publishedAt: new Date() })).toBe(false);
    expect(deletable({ status: 'PUBLISHED', publishedAt: new Date() })).toBe(false);
  });
});
