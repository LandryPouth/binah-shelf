import { deletable, shownStatus } from './listing-status.js';

const approved = { edition: 'APPROVED', work: 'APPROVED' } as const;
const pending = { edition: 'PENDING_REVIEW', work: 'PENDING_REVIEW' } as const;
const refused = { edition: 'REFUSED', work: 'REFUSED' } as const;
const refusedEdition = { edition: 'REFUSED', work: 'APPROVED' } as const;

describe('shownStatus (story 04-06)', () => {
  it('names every status of « Mes livres »', () => {
    expect(shownStatus({ status: 'DRAFT', quantity: 1 }, approved)).toBe('DRAFT');
    expect(shownStatus({ status: 'PUBLISHED', quantity: 1 }, { edition: 'PENDING_REVIEW', work: 'APPROVED' })).toBe('WAITING_REVIEW');
    expect(shownStatus({ status: 'PUBLISHED', quantity: 1 }, { edition: 'APPROVED', work: 'PENDING_REVIEW' })).toBe('WAITING_REVIEW');
    expect(shownStatus({ status: 'PUBLISHED', quantity: 2 }, approved)).toBe('ONLINE');
    expect(shownStatus({ status: 'PUBLISHED', quantity: 0 }, approved)).toBe('SOLD_OUT');
    expect(shownStatus({ status: 'WITHDRAWN', quantity: 1 }, approved)).toBe('WITHDRAWN');
    expect(shownStatus({ status: 'DRAFT', quantity: 1 }, refused)).toBe('REFUSED');
  });

  it('a draft on a pending reference is a draft; a withdrawn copy of a refused one shows the refusal (review P2-1)', () => {
    expect(shownStatus({ status: 'DRAFT', quantity: 1 }, pending)).toBe('DRAFT');
    expect(shownStatus({ status: 'WITHDRAWN', quantity: 1 }, refusedEdition)).toBe('REFUSED');
    expect(shownStatus({ status: 'WITHDRAWN', quantity: 0 }, { edition: 'APPROVED', work: 'REFUSED' })).toBe('REFUSED');
    expect(shownStatus({ status: 'WITHDRAWN', quantity: 1 }, pending)).toBe('WITHDRAWN');
  });

  it('a draft never published is deletable; on a refused reference, any copy not public (D1, 05/12)', () => {
    expect(deletable({ status: 'DRAFT', publishedAt: null }, approved)).toBe(true);
    expect(deletable({ status: 'DRAFT', publishedAt: null }, pending)).toBe(true);
    expect(deletable({ status: 'DRAFT', publishedAt: new Date() }, approved)).toBe(false);
    expect(deletable({ status: 'DRAFT', publishedAt: new Date() }, pending)).toBe(false);
    expect(deletable({ status: 'WITHDRAWN', publishedAt: new Date() }, approved)).toBe(false);
    expect(deletable({ status: 'PUBLISHED', publishedAt: new Date() }, approved)).toBe(false);
    // Readers never saw a copy of a refused reference: the seller deletes it, then proposes the book again.
    expect(deletable({ status: 'DRAFT', publishedAt: new Date() }, refused)).toBe(true);
    expect(deletable({ status: 'WITHDRAWN', publishedAt: new Date() }, refusedEdition)).toBe(true);
    expect(deletable({ status: 'PUBLISHED', publishedAt: new Date() }, refused)).toBe(false);
  });
});
