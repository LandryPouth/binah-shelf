import { nextPollAfterFailure, nextPollAt } from './poll-schedule.js';

const created = new Date('2026-12-18T10:00:00Z');
const at = (ms: number) => new Date(created.getTime() + ms);

describe('nextPollAt (G1): 5 s for 2 min, 30 s to 15 min, 5 min to 24 h, then the owner', () => {
  it.each([
    ['at once', 0, 5_000],
    ['just under 2 min', 119_999, 5_000],
    ['at 2 min', 120_000, 30_000],
    ['just under 15 min', 899_999, 30_000],
    ['at 15 min', 900_000, 300_000],
    ['at 23 h 59', 86_340_000, 300_000],
  ])('%s', (_name, age, step) => {
    expect(nextPollAt(created, at(age))).toEqual(at(age + step));
  });

  it('after a read that could not be written: 5 s while the books may be held, then as usual (review 2)', () => {
    expect(nextPollAfterFailure(created, at(0))).toEqual(at(5_000));
    expect(nextPollAfterFailure(created, at(899_999))).toEqual(at(904_999));
    expect(nextPollAfterFailure(created, at(900_000))).toEqual(at(1_200_000));
    expect(nextPollAfterFailure(created, at(86_400_000))).toBeNull();
  });

  it('while the books are held, never later than 10 s before the hold ends, then every 5 s until it does (review 3)', () => {
    const hold = at(600_000);
    expect(nextPollAt(created, at(300_000), hold)).toEqual(at(330_000));
    expect(nextPollAt(created, at(570_000), hold)).toEqual(at(590_000));
    expect(nextPollAt(created, at(590_000), hold)).toEqual(at(595_000));
    expect(nextPollAt(created, at(599_000), hold)).toEqual(at(604_000));
    // Over: as usual.
    expect(nextPollAt(created, at(600_000), hold)).toEqual(at(630_000));
    expect(nextPollAt(created, at(86_400_000), at(86_500_000))).toBeNull();
  });

  it('gives up at 24 h', () => {
    expect(nextPollAt(created, at(86_400_000))).toBeNull();
    expect(nextPollAt(created, at(90_000_000))).toBeNull();
  });
});
