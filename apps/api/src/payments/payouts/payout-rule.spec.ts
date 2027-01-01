import { DISBURSEMENT_MAX_XAF } from '../disbursements/disbursement-rule.js';
import { batchHour, batchLimitXaf, doualaDay, nextPayoutAt, PAYOUT_MAX_XAF, PAYOUT_MIN_XAF, payoutAmountXaf, payoutState, type PayoutFacts } from './payout-rule.js';

/*
 * The 10:00 batch's rules (story 08-06), pure: the amount (P5, P6), the share of the day's limit (P9
 * to P11), the order of the shop view's states, Douala's day and the next 10:00.
 */

describe('the amount of a payout', () => {
  it('nothing under 500 F, else the balance, 500 000 F at most (P5, P6)', () => {
    expect([-3000, 0, 499, 500, 501, 500_000, 500_001, 700_000].map(payoutAmountXaf)).toEqual([null, null, null, 500, 501, 500_000, 500_000, 500_000]);
  });

  it('one payout is never above one disbursement’s limit (08-14)', () => {
    expect(PAYOUT_MAX_XAF).toBe(DISBURSEMENT_MAX_XAF);
    expect(PAYOUT_MIN_XAF).toBe(500);
  });

  it('the batch fills 90 % of the day’s limit, rounded down, never more', () => {
    expect([1_000_000, 550_555, 1].map(batchLimitXaf)).toEqual([900_000, 495_499, 0]);
  });
});

describe('the days and hours, in Douala (UTC+1)', () => {
  it('a day starts at 23:00 UTC', () => {
    expect(doualaDay(new Date('2027-01-04T22:59:00Z'))).toBe('2027-01-04');
    expect(doualaDay(new Date('2027-01-04T23:00:00Z'))).toBe('2027-01-05');
  });

  it('the batch’s window is 10:00 to 11:59', () => {
    const at = (time: string) => batchHour(new Date(`2027-01-04T${time}+01:00`));
    expect([at('09:59:59'), at('10:00:00'), at('11:50:00'), at('11:59:59'), at('12:00:00'), at('00:01:00')]).toEqual([false, true, true, true, false, false]);
  });

  it('the next 10:00: today before it, else tomorrow; tomorrow too once today has its payout', () => {
    const next = (time: string, paidToday = false) => nextPayoutAt(new Date(`${time}+01:00`), paidToday).toISOString();
    expect(next('2027-01-04T00:01:00')).toBe('2027-01-04T09:00:00.000Z');
    expect(next('2027-01-04T09:59:59')).toBe('2027-01-04T09:00:00.000Z');
    expect(next('2027-01-04T10:00:00')).toBe('2027-01-05T09:00:00.000Z');
    expect(next('2027-01-04T23:59:00')).toBe('2027-01-05T09:00:00.000Z');
    expect(next('2027-01-04T08:00:00', true)).toBe('2027-01-05T09:00:00.000Z');
  });
});

describe('what a shop reads: the first state that is true', () => {
  /** Everything true at once: each line below removes the winner and reads the next one. */
  const all: PayoutFacts = { sending: true, checking: true, suspended: true, availableXaf: -1, refused: true, payable: false, scheduled: true, paused: true };

  it.each([
    ['SENDING', {}],
    ['CHECKING', { sending: false }],
    ['SUSPENDED', { sending: false, checking: false }],
    ['OWING', { sending: false, checking: false, suspended: false }],
    ['BELOW_MIN', { sending: false, checking: false, suspended: false, availableXaf: 499 }],
    ['BELOW_MIN', { sending: false, checking: false, suspended: false, availableXaf: 0 }],
    ['NUMBER_REFUSED', { sending: false, checking: false, suspended: false, availableXaf: 500, payable: true }],
    ['NUMBER_LATER', { sending: false, checking: false, suspended: false, availableXaf: 500, refused: false }],
    ['NO_NUMBER', { sending: false, checking: false, suspended: false, availableXaf: 500, refused: false, scheduled: false }],
    ['PAUSED', { sending: false, checking: false, suspended: false, availableXaf: 500, refused: false, payable: true }],
    ['PLANNED', { sending: false, checking: false, suspended: false, availableXaf: 500, refused: false, payable: true, paused: false }],
  ])('%s', (state, change) => {
    expect(payoutState({ ...all, ...change })).toBe(state);
  });
});
