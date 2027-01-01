import { judgedAt, suspendedDuring } from './deadline-rule.js';

/** A wall-clock time in Douala (UTC+1 all year). */
const douala = (day: string, time: string) => new Date(`${day}T${time}:00+01:00`);

describe('when an acceptance deadline is judged (story 18-01)', () => {
  it('judges a deadline of the day at the deadline itself', () => {
    expect(judgedAt(douala('2027-03-10', '10:00'))).toEqual(douala('2027-03-10', '10:00'));
    expect(judgedAt(douala('2027-03-10', '14:30'))).toEqual(douala('2027-03-10', '14:30'));
    expect(judgedAt(douala('2027-03-10', '19:59'))).toEqual(douala('2027-03-10', '19:59'));
  });

  it('judges a deadline from 20:00 on at 10:00 the next day', () => {
    expect(judgedAt(douala('2027-03-10', '20:00'))).toEqual(douala('2027-03-11', '10:00'));
    expect(judgedAt(douala('2027-03-10', '23:45'))).toEqual(douala('2027-03-11', '10:00'));
  });

  it('judges a deadline before 10:00 at 10:00 the same day', () => {
    expect(judgedAt(douala('2027-03-11', '00:30'))).toEqual(douala('2027-03-11', '10:00'));
    expect(judgedAt(douala('2027-03-11', '09:59'))).toEqual(douala('2027-03-11', '10:00'));
  });

  it('crosses the end of a month and of a year', () => {
    expect(judgedAt(douala('2027-03-31', '22:00'))).toEqual(douala('2027-04-01', '10:00'));
    expect(judgedAt(douala('2027-12-31', '23:59'))).toEqual(douala('2028-01-01', '10:00'));
    // 00:00 UTC is 01:00 in Douala: the same Douala day.
    expect(judgedAt(new Date('2027-03-11T00:00:00Z'))).toEqual(douala('2027-03-11', '10:00'));
  });
});

describe('whether a shop was suspended while it had to answer (story 18-01)', () => {
  const from = douala('2027-03-10', '22:30');
  const to = douala('2027-03-11', '10:00');
  const suspended = (day: string, time: string) => ({ action: 'SHOP_SUSPENDED', createdAt: douala(day, time) });
  const back = (day: string, time: string) => ({ action: 'SHOP_REINSTATED', createdAt: douala(day, time) });

  it('sees a suspension inside the time, over its start, over its end, around it, or not yet lifted', () => {
    expect(suspendedDuring([suspended('2027-03-11', '01:00'), back('2027-03-11', '08:00')], from, to)).toBe(true);
    expect(suspendedDuring([suspended('2027-03-01', '08:00'), back('2027-03-10', '23:00')], from, to)).toBe(true);
    expect(suspendedDuring([suspended('2027-03-11', '09:59'), back('2027-03-20', '08:00')], from, to)).toBe(true);
    expect(suspendedDuring([suspended('2027-03-01', '08:00'), back('2027-03-20', '08:00')], from, to)).toBe(true);
    expect(suspendedDuring([suspended('2027-03-11', '01:00')], from, to)).toBe(true);
    expect(suspendedDuring([suspended('2027-03-01', '08:00')], from, to)).toBe(true);
  });

  it('sees none before the payment nor after the judgement', () => {
    expect(suspendedDuring([], from, to)).toBe(false);
    expect(suspendedDuring([suspended('2027-03-01', '08:00'), back('2027-03-05', '08:00')], from, to)).toBe(false);
    expect(suspendedDuring([suspended('2027-03-11', '10:01')], from, to)).toBe(false);
    expect(suspendedDuring([suspended('2027-03-01', '08:00'), back('2027-03-05', '08:00'), suspended('2027-03-12', '08:00'), back('2027-03-13', '08:00')], from, to)).toBe(false);
  });
});
