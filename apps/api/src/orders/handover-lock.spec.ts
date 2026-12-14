import { HANDOVER_LOCKS_MAX, HANDOVER_WINDOW_MS, HANDOVER_WRONG_MAX, HANDOVER_WRONG_PER_CODE_MAX, afterWrongCode, handoverGate } from './handover-lock.js';

const NOW = new Date('2026-12-14T10:00:00Z');
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

describe('the handover lock (story 09-01) and its escalation (story 09-03)', () => {
  it('keeps 09-01’s numbers: 5 wrong codes in 15 minutes, and 3 locks per code before it is blocked', () => {
    expect(HANDOVER_WRONG_MAX).toBe(5);
    expect(HANDOVER_WINDOW_MS).toBe(15 * 60_000);
    expect(HANDOVER_LOCKS_MAX).toBe(3);
    expect(HANDOVER_WRONG_PER_CODE_MAX).toBe(15);
  });

  it('is open below 5 wrong codes in the window, with the tries left', () => {
    expect(handoverGate(0, [], 0)).toEqual({ state: 'open', triesLeft: 5 });
    expect(handoverGate(2, [ago(3), ago(1)], 12)).toEqual({ state: 'open', triesLeft: 3 });
  });

  it('is locked at 5 wrong codes in the window, until the oldest is 15 minutes old', () => {
    const wrong = [ago(10), ago(8), ago(6), ago(4), ago(2)];
    expect(handoverGate(1, wrong, 10)).toEqual({ state: 'locked', until: new Date(ago(10).getTime() + HANDOVER_WINDOW_MS) });
  });

  it('is blocked once the code was locked 3 times, whatever the window holds (the right code too)', () => {
    expect(handoverGate(3, [], 15)).toEqual({ state: 'blocked' });
    expect(handoverGate(3, [ago(1)], 15)).toEqual({ state: 'blocked' });
    expect(handoverGate(4, [], 15)).toEqual({ state: 'blocked' });
  });

  it('a wrong code below the limit: 422 with the tries left, no new lock', () => {
    expect(afterWrongCode(0, [], 0, NOW)).toEqual({ refusal: 'wrong', triesLeft: 4, locks: 0 });
    expect(afterWrongCode(2, [ago(5), ago(4), ago(3)], 13, NOW)).toEqual({ refusal: 'wrong', triesLeft: 1, locks: 2 });
  });

  it('the 5th wrong code locks: one more lock, held until the oldest of the window is 15 minutes old', () => {
    const wrong = [ago(9), ago(7), ago(5), ago(3)];
    expect(afterWrongCode(0, wrong, 4, NOW)).toEqual({ refusal: 'locked', until: new Date(ago(9).getTime() + HANDOVER_WINDOW_MS), locks: 1 });
    expect(afterWrongCode(1, wrong, 9, NOW)).toEqual({ refusal: 'locked', until: new Date(ago(9).getTime() + HANDOVER_WINDOW_MS), locks: 2 });
  });

  it('the wrong code that makes the 3rd lock blocks the code at once', () => {
    expect(afterWrongCode(2, [ago(9), ago(7), ago(5), ago(3)], 14, NOW)).toEqual({ refusal: 'blocked', locks: 3 });
  });

  it('at most 5 × 3 = 15 wrong codes per code generation: the lock count only grows on the 5th of a window', () => {
    let locks = 0;
    let wrongCount = 0;
    let clock = NOW.getTime();
    // Each round: wait out the window, then 5 wrong codes.
    for (let round = 0; round < 10 && handoverGate(locks, [], wrongCount).state !== 'blocked'; round += 1) {
      const window: Date[] = [];
      while (handoverGate(locks, window, wrongCount).state === 'open') {
        const outcome = afterWrongCode(locks, window, wrongCount, new Date(clock));
        wrongCount += 1;
        locks = outcome.locks;
        window.push(new Date(clock));
        clock += 1000;
      }
      clock += HANDOVER_WINDOW_MS;
    }
    expect(locks).toBe(3);
    expect(wrongCount).toBe(15);
  });

  it('the 15th wrong code of one generation blocks the code at any pace: a shop that keeps 4 wrong codes in each window (review 1, P1)', () => {
    // Replays the review's drip: one wrong code a minute, never 5 in a window, so never a lock.
    let locks = 0;
    let total = 0;
    const tries: Date[] = [];
    let clock = NOW.getTime();
    let last: ReturnType<typeof afterWrongCode> | undefined;
    for (let minute = 0; minute < 24 * 60; minute += 1, clock += 4 * 60_000) {
      const window = tries.filter((at) => at.getTime() > clock - HANDOVER_WINDOW_MS);
      if (handoverGate(locks, window, total).state !== 'open') break;
      last = afterWrongCode(locks, window, total, new Date(clock));
      locks = last.locks;
      total += 1;
      tries.push(new Date(clock));
    }
    expect(total).toBe(15);
    expect(last).toEqual({ refusal: 'blocked', locks: 3 });
    expect(handoverGate(locks, [], total)).toEqual({ state: 'blocked' });
    // Blocked by the total alone, even if the lock count were somehow lower.
    expect(handoverGate(0, [], 15)).toEqual({ state: 'blocked' });
  });

  it('the tries left count down to the code’s cap of 15 when it comes before the window’s lock (review 2, P3)', () => {
    // 13 wrong codes in earlier windows, none in this one: 2 left, not 5.
    expect(handoverGate(2, [], 13)).toEqual({ state: 'open', triesLeft: 2 });
    // The 14th wrong code: 1 left, not 4; the 15th then blocks.
    expect(afterWrongCode(2, [], 13, NOW)).toEqual({ refusal: 'wrong', triesLeft: 1, locks: 2 });
    expect(afterWrongCode(2, [ago(1)], 14, NOW)).toEqual({ refusal: 'blocked', locks: HANDOVER_LOCKS_MAX });
    // Far from the cap, the window still decides.
    expect(handoverGate(0, [ago(2)], 1)).toEqual({ state: 'open', triesLeft: 4 });
  });
});
