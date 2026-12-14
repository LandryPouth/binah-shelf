import { changesOf, cursorOf, readCursor } from './journal.presenter.js';

describe('journal presenter (story 10-02)', () => {
  it('lists each field with both sides, leaves internal ids out, masks a number anywhere', () => {
    expect(changesOf({ status: 'PENDING' }, { status: 'APPROVED' })).toEqual([{ field: 'status', before: 'PENDING', after: 'APPROVED' }]);
    expect(changesOf(null, { requestId: 'x', check: 'NIU' })).toEqual([{ field: 'check', before: null, after: 'NIU' }]);
    expect(changesOf({ enabled: false }, { enabled: true })).toEqual([{ field: 'enabled', before: 'false', after: 'true' }]);
    expect(changesOf({ phone: '+237690000012' }, { phone: '+237699112233' })).toEqual([
      { field: 'phone', before: '+237 6•• •• •• 12', after: '+237 6•• •• •• 33' },
    ]);
    const nested = changesOf(null, { contact: { phone: '+237690000012' } });
    expect(nested[0]!.after).not.toContain('690000012');
    expect(changesOf('PENDING', 'APPROVED')).toEqual([{ field: 'value', before: 'PENDING', after: 'APPROVED' }]);
  });

  it('leaves out the migration mark of a change applied by 20261205140000, and keeps a list as a JSON array the web names item by item', () => {
    expect(changesOf(null, { appliedBy: 'migration', requestId: 'r', city: 'DOUALA' })).toEqual([{ field: 'city', before: null, after: 'DOUALA' }]);
    expect(changesOf({ specialities: ['NEUF'] }, { specialities: ['NEUF', 'OCCASION'] })).toEqual([
      { field: 'specialities', before: '["NEUF"]', after: '["NEUF","OCCASION"]' },
    ]);
  });

  it('reads back the cursor it wrote, and nothing else', () => {
    const line = { createdAt: new Date('2026-12-13T10:00:00.123Z'), id: '6f1c2d4e-0b7a-4c3e-9f10-2a3b4c5d6e7f' };
    expect(readCursor(cursorOf(line))).toEqual(line);
    expect(readCursor('not-a-cursor')).toBeNull();
    expect(readCursor(Buffer.from('2026-12-13T10:00:00.123Z|nope').toString('base64url'))).toBeNull();
    expect(readCursor(Buffer.from(`yesterday|${line.id}`).toString('base64url'))).toBeNull();
    expect(readCursor(Buffer.from(`2026-12-13T10:00:00.123Z|${line.id}|x`).toString('base64url'))).toBeNull();
  });
});
