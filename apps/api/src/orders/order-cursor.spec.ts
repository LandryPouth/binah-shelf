import { decodeOrderCursor, encodeOrderCursor } from './order-cursor.js';

describe('the cursor of « Mes commandes » (story 07-05)', () => {
  it('reads back what it wrote', () => {
    const cursor = { createdAt: new Date('2026-12-12T09:15:00.123Z'), id: '0b6f3c1e-4a2d-4f7e-9c11-2d3e4f5a6b7c' };
    expect(decodeOrderCursor(encodeOrderCursor(cursor))).toEqual(cursor);
  });

  it('refuses anything that is not one of its cursors', () => {
    const bad = (text: string) => Buffer.from(text).toString('base64url');
    for (const raw of ['', 'not a cursor', 'x'.repeat(200), bad('2026-12-12T09:15:00.123Z'), bad('2026-12-12|0b6f3c1e-4a2d-4f7e-9c11-2d3e4f5a6b7c'), bad('2026-12-12T09:15:00.123Z|nope'), bad('2026-13-40T09:15:00.123Z|0b6f3c1e-4a2d-4f7e-9c11-2d3e4f5a6b7c'), bad('2026-12-12T09:15:00.123Z|0b6f3c1e-4a2d-4f7e-9c11-2d3e4f5a6b7c|x')])
      expect(decodeOrderCursor(raw)).toBeNull();
  });
});
