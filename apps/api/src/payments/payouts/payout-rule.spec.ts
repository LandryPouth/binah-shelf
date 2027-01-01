import { DISBURSEMENT_MAX_XAF } from '../disbursements/disbursement-rule.js';
import { batchHour, batchLimitXaf, doualaDay, isLastPass, nextPayoutAt, numberRefused, PAYOUT_MAX_XAF, PAYOUT_MIN_XAF, payoutAmountXaf, payoutCapXaf, payoutState, previousLastPassAt, type PayoutFacts } from './payout-rule.js';

/*
 * The 10:00 batch's rules (story 08-06), pure: the amount (P5, P6), the share of the day's limit (P9
 * to P11), the order of the shop view's states, Douala's day and the next 10:00.
 */

describe('the amount of a payout', () => {
  it('nothing under 500 F, else the balance, 500 000 F at most (P5, P6)', () => {
    expect([-3000, 0, 499, 500, 501, 500_000, 500_001, 700_000].map((available) => payoutAmountXaf(available, PAYOUT_MAX_XAF))).toEqual([null, null, null, 500, 501, 500_000, 500_000, 500_000]);
  });

  it('one payout is never above one disbursement’s limit (08-14)', () => {
    expect(PAYOUT_MAX_XAF).toBe(DISBURSEMENT_MAX_XAF);
    expect(PAYOUT_MIN_XAF).toBe(500);
  });

  it('the batch fills 90 % of the day’s limit, rounded down, never more', () => {
    expect([1_000_000, 550_555, 1].map(batchLimitXaf)).toEqual([900_000, 495_499, 0]);
  });

  it('a lowered day’s limit lowers each payout, whole francs; under 500 F none leaves', () => {
    expect([1_000_000, 555_556, 555_555, 500_000, 556, 555].map(payoutCapXaf)).toEqual([500_000, 500_000, 499_999, 450_000, 500, 499]);
    expect([payoutAmountXaf(700_000, 450_000), payoutAmountXaf(1_000, 500), payoutAmountXaf(1_000, 499)]).toEqual([450_000, 500, null]);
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

  it('the next 10:00: today’s until the 11:50 pass, else tomorrow; tomorrow too once today has its payout', () => {
    const next = (time: string, paidToday = false) => nextPayoutAt(new Date(`${time}+01:00`), paidToday).toISOString();
    expect(next('2027-01-04T00:01:00')).toBe('2027-01-04T09:00:00.000Z');
    expect(next('2027-01-04T09:59:59')).toBe('2027-01-04T09:00:00.000Z');
    expect(next('2027-01-04T10:20:00')).toBe('2027-01-04T09:00:00.000Z');
    expect(next('2027-01-04T11:49:59')).toBe('2027-01-04T09:00:00.000Z');
    expect(next('2027-01-04T11:50:00')).toBe('2027-01-05T09:00:00.000Z');
    expect(next('2027-01-04T10:20:00', true)).toBe('2027-01-05T09:00:00.000Z');
    expect(next('2027-01-04T23:59:00')).toBe('2027-01-05T09:00:00.000Z');
    expect(next('2027-01-04T08:00:00', true)).toBe('2027-01-05T09:00:00.000Z');
  });

  it('the last pass is 11:50; money available at yesterday’s was due before today', () => {
    const last = (time: string) => isLastPass(new Date(`2027-01-04T${time}+01:00`));
    expect([last('10:00:00'), last('11:49:59'), last('11:50:00'), last('11:59:59')]).toEqual([false, false, true, true]);
    for (const time of ['00:00:00', '10:00:00', '11:50:00', '23:59:59']) expect(previousLastPassAt(new Date(`2027-01-04T${time}+01:00`)).toISOString()).toBe('2027-01-03T10:50:00.000Z');
  });
});

describe('what a shop reads: the first state that is true', () => {
  /** Everything true at once: each line below removes the winner and reads the next one. */
  const all: PayoutFacts = { sending: true, waiting: true, checking: true, suspended: true, availableXaf: -1, refused: true, payable: false, scheduled: true, pending: true, paused: true };
  /** Nothing under way, no debt, not suspended. */
  const idle = { sending: false, checking: false, suspended: false };

  it.each([
    ['WAITING', {}],
    ['SENDING', { waiting: false }],
    ['CHECKING', { sending: false }],
    // A suspended shop that owes has nothing kept for it.
    ['OWING', { sending: false, checking: false }],
    ['SUSPENDED', { sending: false, checking: false, availableXaf: 0 }],
    ['BELOW_MIN', { ...idle, availableXaf: 499 }],
    ['BELOW_MIN', { ...idle, availableXaf: 0 }],
    // The replacement of a refused number waits: nothing left to check or change.
    ['NUMBER_LATER', { ...idle, availableXaf: 500, payable: true }],
    // A replacement typed and not confirmed yet, of a refused number or of none.
    ['NUMBER_PENDING', { ...idle, availableXaf: 500, payable: true, scheduled: false }],
    ['NUMBER_REFUSED', { ...idle, availableXaf: 500, payable: true, scheduled: false, pending: false }],
    ['NUMBER_LATER', { ...idle, availableXaf: 500, refused: false }],
    ['NUMBER_PENDING', { ...idle, availableXaf: 500, refused: false, scheduled: false }],
    ['NO_NUMBER', { ...idle, availableXaf: 500, refused: false, scheduled: false, pending: false }],
    // A number that can be paid is paid, whatever change is under way.
    ['PAUSED', { ...idle, availableXaf: 500, refused: false, payable: true }],
    ['PLANNED', { ...idle, availableXaf: 500, refused: false, payable: true, paused: false }],
  ])('%s', (state, change) => {
    expect(payoutState({ ...all, ...change })).toBe(state);
  });
});

describe('a number MMGate refused', () => {
  const refused = { status: 'FAILED', reason: 'BAD_NUMBER', numberClearedAt: null, payoutNumber: { msisdn: '671731450' } };

  it('the same digits, until the owner says they are good or another payout is the latest', () => {
    expect(numberRefused(refused, '671731450')).toBe(true);
    expect(numberRefused(refused, '671731451')).toBe(false);
    expect(numberRefused({ ...refused, numberClearedAt: new Date() }, '671731450')).toBe(false);
    expect(numberRefused({ ...refused, reason: 'REFUSED' }, '671731450')).toBe(false);
    expect(numberRefused({ ...refused, status: 'PAID', reason: null }, '671731450')).toBe(false);
    expect(numberRefused(null, '671731450')).toBe(false);
  });
});
