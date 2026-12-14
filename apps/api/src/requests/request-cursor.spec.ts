import { decodeRequestCursor, encodeRequestCursor } from './request-cursor.js';

describe('request cursor (story 11-04)', () => {
  it('round-trips, and refuses anything not of ours', () => {
    const cursor = { rank: 41, at: new Date('2026-12-13T10:00:00.000Z'), id: '00000000-0000-4000-8000-000000000001' };
    expect(decodeRequestCursor(encodeRequestCursor(cursor))).toEqual(cursor);
    for (const raw of ['garbage', '', 'a'.repeat(200), Buffer.from('x|2026-12-13T10:00:00.000Z|00000000-0000-4000-8000-000000000001').toString('base64url'), Buffer.from('1|2026-13-40T10:00:00.000Z|00000000-0000-4000-8000-000000000001').toString('base64url'), Buffer.from('1|2026-12-13T10:00:00.000Z|nope').toString('base64url')])
      expect(decodeRequestCursor(raw)).toBeNull();
  });
});
