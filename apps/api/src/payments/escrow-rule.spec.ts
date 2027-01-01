import { escrowReleaseConfig, RELEASE_MARGIN_MS, releaseProgress, releaseVerdict, type ReleaseFacts } from './escrow-rule.js';

/* Story 08-13: when an order's money may be released, one rule at a time. */
const HOUR = 3_600_000;
const MINUTE = 60_000;
const NOW = new Date('2027-01-01T12:00:00.000Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms);

const DUE: ReleaseFacts = {
  status: 'HANDED_OVER',
  handedOverAt: ago(30 * HOUR),
  now: NOW,
  hours: 24,
  closed: false,
  disputeOpen: false,
  refundOwed: false,
  heldXaf: 15_690,
  expectedXaf: 15_690,
};

describe('the release rule (story 08-13)', () => {
  it('the margin over the 24 h is 5 minutes', () => {
    expect(RELEASE_MARGIN_MS).toBe(5 * MINUTE);
  });

  it.each<[string, Partial<ReleaseFacts>, string]>([
    ['handed over long enough ago, nothing in the way', {}, 'RELEASE'],
    ['handed over 24 h 04 ago', { handedOverAt: ago(24 * HOUR + 4 * MINUTE) }, 'TOO_EARLY'],
    ['handed over 24 h 05 less a millisecond ago', { handedOverAt: ago(24 * HOUR + 5 * MINUTE - 1) }, 'TOO_EARLY'],
    ['handed over 24 h 05 ago', { handedOverAt: ago(24 * HOUR + 5 * MINUTE) }, 'RELEASE'],
    ['48 h asked: 47 h ago', { hours: 48, handedOverAt: ago(47 * HOUR) }, 'TOO_EARLY'],
    ['48 h asked: 49 h ago', { hours: 48, handedOverAt: ago(49 * HOUR) }, 'RELEASE'],
    ['paid, not handed over', { status: 'PAID', handedOverAt: null }, 'NOT_HANDED_OVER'],
    ['accepted, not handed over', { status: 'ACCEPTED' }, 'NOT_HANDED_OVER'],
    ['ready, not handed over', { status: 'READY_FOR_HANDOVER' }, 'NOT_HANDED_OVER'],
    ['handed over without its date', { handedOverAt: null }, 'NOT_HANDED_OVER'],
    ['already closed', { closed: true }, 'CLOSED'],
    ['a dispute open', { disputeOpen: true }, 'DISPUTE'],
    ['a refund owed', { refundOwed: true }, 'REFUND_OWED'],
    ['one franc less than expected', { heldXaf: 15_689 }, 'MISMATCH'],
    ['one franc more than expected', { heldXaf: 15_691 }, 'MISMATCH'],
    ['nothing held, nothing expected', { heldXaf: 0, expectedXaf: 0 }, 'NOTHING_HELD'],
    // A frozen order is never an alert: the amount is judged last.
    ['a dispute open and a wrong amount', { disputeOpen: true, heldXaf: 1 }, 'DISPUTE'],
    ['too early and a wrong amount', { handedOverAt: ago(HOUR), heldXaf: 1 }, 'TOO_EARLY'],
  ])('%s: %s → %s', (_, over, verdict) => {
    expect(releaseVerdict({ ...DUE, ...over })).toBe(verdict);
  });
});

describe('what the order’s page says of a release that is on (story 08-13)', () => {
  it.each<[string, number, string]>([
    ['its time a millisecond ahead', -1, 'HELD'],
    ['its time now', 0, 'RELEASING'],
    ['1 h past', HOUR, 'RELEASING'],
    ['1 h and a millisecond past: it fails at every run', HOUR + 1, 'HELD_STOPPED'],
    ['a week past', 7 * 24 * HOUR, 'HELD_STOPPED'],
  ])('%s → %s', (_, past, state) => {
    expect(releaseProgress(ago(past), NOW)).toBe(state);
  });
});

describe('ESCROW_RELEASE_HOURS and ESCROW_RELEASE_ENABLED (story 08-13)', () => {
  it('24 hours and enabled when unset', () => {
    expect(escrowReleaseConfig({})).toEqual({ hours: 24, enabled: true });
    expect(escrowReleaseConfig({ ESCROW_RELEASE_HOURS: '48', ESCROW_RELEASE_ENABLED: 'false' })).toEqual({ hours: 48, enabled: false });
    expect(escrowReleaseConfig({ ESCROW_RELEASE_HOURS: '24', ESCROW_RELEASE_ENABLED: 'true' })).toEqual({ hours: 24, enabled: true });
  });

  it.each(['23', '0', '-24', '24.5', 'un jour', '721'])('ESCROW_RELEASE_HOURS=%s is refused, by its name', (value) => {
    expect(() => escrowReleaseConfig({ ESCROW_RELEASE_HOURS: value })).toThrow(/ESCROW_RELEASE_HOURS/);
  });

  it.each(['0', 'no', 'FALSE '])('ESCROW_RELEASE_ENABLED=%s is refused: a typo must not leave releases on', (value) => {
    expect(() => escrowReleaseConfig({ ESCROW_RELEASE_ENABLED: value })).toThrow(/ESCROW_RELEASE_ENABLED/);
  });
});
