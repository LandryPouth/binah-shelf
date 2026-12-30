import { describe, expect, it } from 'vitest';
import { formatCameroonPhone, normalizeCameroonPhone, operatorOf } from './phone.ts';

describe('the shop phone', () => {
  it('typed any usual way, the same E.164; another country or length, null', () => {
    for (const typed of ['6 99 12 40 21', '+237 699 12 40 21', '00237.699.12.40.21', '237699124021'])
      expect(normalizeCameroonPhone(typed)).toBe('+237699124021');
    for (const typed of ['+33 6 12 34 56 78', '69912402', '5 99 12 40 21', ''])
      expect(normalizeCameroonPhone(typed)).toBeNull();
  });

  it('the operator of a paying number, by its first digits; one we do not know says nothing', () => {
    for (const orange of ['640123456', '655123456', '659123456', '686123456', '689123456', '690123456', '699123456']) expect([orange, operatorOf(orange)]).toEqual([orange, 'ORANGE']);
    for (const mtn of ['650123456', '654123456', '671731430', '680123456', '683123456']) expect([mtn, operatorOf(mtn)]).toEqual([mtn, 'MTN']);
    for (const unknown of ['620123456', '641123456', '660123456', '684123456', '685123456', '222123456', '69012345', '']) expect([unknown, operatorOf(unknown)]).toEqual([unknown, null]);
  });

  it('written as the boards write it', () => {
    expect(formatCameroonPhone('+237699124021')).toBe('+237 6 99 12 40 21');
  });
});
