import { grantRole, main, type UserTable } from './grant-role.js';

/** An in-memory user table: the unit tests never reach a database. */
function table(users: { id: string; email: string; deleted?: boolean }[]) {
  const updates: { id: string; role: string }[] = [];
  const db: UserTable = {
    user: {
      findFirst: async ({ where }) => {
        const found = users.find((u) => u.email === where.email && !u.deleted);
        return found ? { id: found.id } : null;
      },
      update: async ({ where, data }) => {
        updates.push({ id: where.id, role: data.role });
        return {};
      },
    },
  };
  return { db, updates };
}

describe('grant-role (admin:grant / seller:grant)', () => {
  it('sets the role on the existing account, matching the email case-insensitively', async () => {
    const { db, updates } = table([{ id: 'u1', email: 'aicha@example.com' }]);
    expect(await grantRole(db, '  AICHA@example.com ', 'ADMIN')).toEqual({
      ok: true,
      userId: 'u1',
    });
    expect(updates).toEqual([{ id: 'u1', role: 'ADMIN' }]);
  });

  it('an unknown email exits non-zero and changes nothing', async () => {
    const { db, updates } = table([{ id: 'u1', email: 'aicha@example.com' }]);
    const lines: string[] = [];
    expect(await main(['admin', 'nobody@example.com'], db, (l) => lines.push(l))).toBe(1);
    expect(updates).toEqual([]);
    expect(lines.join('\n')).not.toContain('nobody@example.com');
  });

  it('a deleted account is unknown', async () => {
    const { db, updates } = table([
      { id: 'u1', email: 'gone@example.com', deleted: true },
    ]);
    expect(await main(['seller', 'gone@example.com'], db, () => {})).toBe(1);
    expect(updates).toEqual([]);
  });

  it('logs the account id, never the email', async () => {
    const { db } = table([{ id: 'u1', email: 'aicha@example.com' }]);
    const lines: string[] = [];
    expect(await main(['seller', 'aicha@example.com'], db, (l) => lines.push(l))).toBe(0);
    expect(lines).toEqual(['Role SELLER granted to account u1.']);
  });

  it.each([[[]], [['owner', 'a@b.c']], [['admin']], [['admin', 'a@b.c', 'extra']]])(
    'a bad call %j exits 2 and changes nothing',
    async (argv) => {
      const { db, updates } = table([{ id: 'u1', email: 'a@b.c' }]);
      expect(await main(argv, db, () => {})).toBe(2);
      expect(updates).toEqual([]);
    },
  );
});
