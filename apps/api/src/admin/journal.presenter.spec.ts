import { changesOf, cursorOf, presentLine, readCursor } from './journal.presenter.js';

describe('journal presenter (story 10-02)', () => {
  it('lists each field with both sides, leaves internal ids out, masks a number anywhere', () => {
    expect(changesOf({ status: 'PENDING' }, { status: 'APPROVED' })).toEqual([{ field: 'status', before: 'PENDING', after: 'APPROVED' }]);
    expect(changesOf(null, { requestId: 'x', check: 'NIU' })).toEqual([{ field: 'check', before: null, after: 'NIU' }]);
    // The row an undo undoes (story 08-16): an id, kept in the journal, never shown.
    expect(changesOf(null, { reversesId: 'x', kind: 'FEE' })).toEqual([{ field: 'kind', before: null, after: 'FEE' }]);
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
  it('names an order by its ref, and leaves the ref out of the changes (story 09-01, review round 2)', () => {
    const names = { viewerId: 'v', systemId: 's', accounts: new Map(), shops: new Map() };
    const line = {
      id: 'l', actorId: 'a', action: 'ORDER_HANDED_OVER', subjectType: 'Order', subjectId: 'o', reason: null, createdAt: new Date('2026-12-14T09:00:00Z'),
      before: { status: 'READY_FOR_HANDOVER' },
      after: { status: 'HANDED_OVER', handedOverAt: '2026-12-14T09:00:00.000Z', orderRef: 'BNH-1412-0007' },
    };
    const shown = presentLine(line, names);
    expect(shown.subject).toEqual({ type: 'order', id: 'o', name: 'BNH-1412-0007', openable: false });
    expect(shown.changes.map((change) => change.field)).toEqual(['status', 'handedOverAt']);
    expect(presentLine({ ...line, after: { status: 'HANDED_OVER' } }, names).subject.name).toBeNull();
  });
  it('a dispute line names its dispute, so the guichet opens it even once decided (review 09-05 round 2)', () => {
    const names = { viewerId: 'v', systemId: 's', accounts: new Map(), shops: new Map() };
    const disputeId = '0b6a8f8e-5d2c-4d6e-9b1a-2f3c4d5e6f70';
    const line = {
      id: 'l', actorId: 'a', action: 'DISPUTE_DECIDED', subjectType: 'Order', subjectId: 'o', reason: 'Les photos montrent les pages.', createdAt: new Date('2026-12-18T09:00:00Z'),
      before: { disputeId, status: 'ESCALATED', outcome: null },
      after: { disputeId, status: 'DECIDED', outcome: 'NO_REFUND', orderRef: 'BNH-1812-0001' },
    };
    expect(presentLine(line, names).subject).toEqual({ type: 'order', id: 'o', name: 'BNH-1812-0001', openable: false, disputeId });
    // 09-04's lines hold it in `after` only; a value that is not an id is never linked.
    expect(presentLine({ ...line, action: 'DISPUTE_ESCALATED', before: null, after: { disputeId, escalatedBy: 'SYSTEM' } }, names).subject.disputeId).toBe(disputeId);
    expect(presentLine({ ...line, before: null, after: { disputeId: 'x/../y' } }, names).subject).not.toHaveProperty('disputeId');
    expect(presentLine({ ...line, action: 'ORDER_HANDED_OVER', before: null, after: { status: 'HANDED_OVER' } }, names).subject).not.toHaveProperty('disputeId');
  });
});
