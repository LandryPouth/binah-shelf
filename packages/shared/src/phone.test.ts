import { describe, expect, it } from 'vitest';
import { formatCameroonPhone, normalizeCameroonPhone } from './phone.ts';

describe('the shop phone', () => {
  it('typed any usual way, the same E.164; another country or length, null', () => {
    for (const typed of ['6 99 12 40 21', '+237 699 12 40 21', '00237.699.12.40.21', '237699124021'])
      expect(normalizeCameroonPhone(typed)).toBe('+237699124021');
    for (const typed of ['+33 6 12 34 56 78', '69912402', '5 99 12 40 21', ''])
      expect(normalizeCameroonPhone(typed)).toBeNull();
  });

  it('written as the boards write it', () => {
    expect(formatCameroonPhone('+237699124021')).toBe('+237 6 99 12 40 21');
  });
});
