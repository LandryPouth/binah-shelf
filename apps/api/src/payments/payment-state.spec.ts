import type { ProviderOperationState } from '../generated/prisma/enums.js';
import { orderEnded, readerState, tellingOperation } from './payment-state.js';

const op = (state: ProviderOperationState, extra: { orderOutcome?: 'PAID' | 'EXPIRED' | 'ALREADY_PAID' | null; raw?: unknown } = {}) => ({
  state,
  orderOutcome: extra.orderOutcome ?? null,
  raw: extra.raw ?? null,
});

describe('readerState (story 08-01): what the reader’s page reads', () => {
  it('waits for the phone while the operation is open', () => {
    for (const state of ['SENDING', 'ACCEPTED', 'PENDING'] as const) expect(readerState('PENDING_PAYMENT', op(state))).toEqual({ state: 'WAITING_PHONE', failure: null });
  });

  it('checks when nobody knows: a timeout, a check past 24 h', () => {
    expect(readerState('PENDING_PAYMENT', op('UNKNOWN'))).toEqual({ state: 'CHECKING', failure: null });
    expect(readerState('PENDING_PAYMENT', op('REQUIRES_REVIEW'))).toEqual({ state: 'CHECKING', failure: null });
  });

  it('says the money is owed back when the order could no longer be paid, swept or not', () => {
    for (const status of ['PAYMENT_EXPIRED', 'CANCELLED', 'PENDING_PAYMENT'] as const) expect(readerState(status, op('SUCCEEDED', { orderOutcome: 'EXPIRED' }))).toEqual({ state: 'REFUND_DUE', failure: null });
  });

  it('says the money is owed back when something else had paid the order (review 2)', () => {
    for (const status of ['PAID', 'HANDED_OVER'] as const) expect(readerState(status, op('SUCCEEDED', { orderOutcome: 'ALREADY_PAID' }))).toEqual({ state: 'REFUND_DUE', failure: null });
  });

  it('never asks to confirm on the phone once the order ended', () => {
    for (const status of ['PAYMENT_EXPIRED', 'CANCELLED'] as const) expect(readerState(status, op('PENDING'))).toEqual({ state: 'CHECKING', failure: null });
    expect(readerState('PENDING_PAYMENT', op('ACCEPTED'), true)).toEqual({ state: 'CHECKING', failure: null });
    const now = new Date('2026-12-18T10:00:00Z');
    expect(orderEnded({ status: 'PENDING_PAYMENT', holdExpiresAt: now }, now)).toBe(true);
    expect(orderEnded({ status: 'PENDING_PAYMENT', holdExpiresAt: new Date(now.getTime() + 1) }, now)).toBe(false);
    expect(orderEnded({ status: 'PAID', holdExpiresAt: now }, now)).toBe(false);
  });

  it('reads the try not refused, whatever its date, else the last one', () => {
    expect(tellingOperation([op('CANCELLED'), op('ACCEPTED')])?.state).toBe('ACCEPTED');
    expect(tellingOperation([op('CANCELLED', { raw: 1 }), op('CANCELLED', { raw: 2 })])?.raw).toBe(1);
    expect(tellingOperation([])).toBeNull();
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
