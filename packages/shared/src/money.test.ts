import { describe, expect, it } from 'vitest';
import { COMMISSION_RATE_PERCENT, commissionXaf, formatXaf, xafDigits } from './money.ts';

const NNBSP = '\u202F';

describe('formatXaf', () => {
  it('groups thousands with a narrow no-break space and ends with F', () => {
    expect(formatXaf(7500)).toBe(`7${NNBSP}500${NNBSP}F`);
  });

  it('keeps small amounts ungrouped', () => {
    expect(formatXaf(0)).toBe(`0${NNBSP}F`);
    expect(formatXaf(950)).toBe(`950${NNBSP}F`);
  });

  it('groups millions', () => {
    expect(formatXaf(1250000)).toBe(`1${NNBSP}250${NNBSP}000${NNBSP}F`);
  });

  it('formats a negative amount with a leading minus sign', () => {
    expect(formatXaf(-2500)).toBe(`-2${NNBSP}500${NNBSP}F`);
  });

  it('refuses a non-integer amount (XAF has no decimals)', () => {
    expect(() => formatXaf(7500.5)).toThrow(RangeError);
    expect(() => formatXaf(Number.NaN)).toThrow(RangeError);
  });
});

describe('xafDigits', () => {
  it('groups the amount like formatXaf, without the unit', () => {
    expect(xafDigits(2000)).toBe('2\u202F000');
    expect(xafDigits(950)).toBe('950');
    expect(xafDigits(1250000)).toBe('1\u202F250\u202F000');
    expect(() => xafDigits(1.5)).toThrow(RangeError);
  });
});

describe('commissionXaf (rule A1)', () => {
  it('takes 10 % at launch: 7 500 F gives 750 F', () => {
    expect(COMMISSION_RATE_PERCENT).toBe(10);
    expect(commissionXaf(7500)).toBe(750);
  });

  it('follows another rate and rounds to whole francs', () => {
    expect(commissionXaf(7500, 5)).toBe(375);
    expect(commissionXaf(2550, 7)).toBe(179);
  });
});
