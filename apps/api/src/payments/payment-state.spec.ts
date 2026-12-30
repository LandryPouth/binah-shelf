import type { ProviderOperationState } from '../generated/prisma/enums.js';
import { readerState } from './payment-state.js';

const op = (state: ProviderOperationState, extra: { orderOutcome?: 'PAID' | 'EXPIRED' | null; raw?: unknown } = {}) => ({
  state,
  orderOutcome: extra.orderOutcome ?? null,
  raw: extra.raw ?? null,
});

describe('readerState (story 08-01): what the reader’s page reads', () => {
  it('waits for the phone while the operation is open', () => {
    for (const state of ['SENDING', 'ACCEPTED', 'PENDING'] as const) expect(readerState('PENDING_PAYMENT', op(state))).toEqual({ state: 'WAITING_PHONE', failure: null });
  });

  it('checks when nobody knows: a timeout, a check past 24 h, money for an order that could not be paid', () => {
    expect(readerState('PENDING_PAYMENT', op('UNKNOWN'))).toEqual({ state: 'CHECKING', failure: null });
    expect(readerState('PENDING_PAYMENT', op('REQUIRES_REVIEW'))).toEqual({ state: 'CHECKING', failure: null });
    expect(readerState('PAYMENT_EXPIRED', op('SUCCEEDED', { orderOutcome: 'EXPIRED' }))).toEqual({ state: 'CHECKING', failure: null });
  });

  it('is paid once the order is, whatever the operation says', () => {
    expect(readerState('PAID', op('SUCCEEDED', { orderOutcome: 'PAID' }))).toEqual({ state: 'PAID', failure: null });
    expect(readerState('HANDED_OVER', op('PENDING'))).toEqual({ state: 'PAID', failure: null });
    expect(readerState('ACCEPTED', null)).toEqual({ state: 'PAID', failure: null });
    expect(readerState('CANCELLED', op('SUCCEEDED', { orderOutcome: 'PAID' }))).toEqual({ state: 'PAID', failure: null });
  });

  it('fails with why: refused on the phone, duplicate, bad number, anything else unavailable', () => {
    expect(readerState('PENDING_PAYMENT', op('CANCELLED', { raw: { kind: 'cancelled' } }))).toEqual({ state: 'FAILED', failure: 'REFUSED' });
    expect(readerState('PENDING_PAYMENT', op('CANCELLED', { raw: { kind: 'duplicate' } }))).toEqual({ state: 'FAILED', failure: 'DUPLICATE' });
    expect(readerState('PENDING_PAYMENT', op('CANCELLED', { raw: { kind: 'bad_number' } }))).toEqual({ state: 'FAILED', failure: 'BAD_NUMBER' });
    expect(readerState('PENDING_PAYMENT', op('CANCELLED', { raw: { kind: 'auth' } }))).toEqual({ state: 'FAILED', failure: 'UNAVAILABLE' });
    expect(readerState('CANCELLED', op('CANCELLED', { raw: null }))).toEqual({ state: 'FAILED', failure: 'UNAVAILABLE' });
  });
});
