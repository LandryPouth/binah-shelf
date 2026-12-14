import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { grantRole, main, type UserTable } from './grant-role.js';

/** An in-memory user table: the unit tests never reach a database. */
const CREATED = new Date('2026-11-29T10:00:00.000Z');
const VERIFIED = new Date('2026-11-29T10:05:00.000Z');

function table(
  users: {
    id: string;
    email: string;
    deleted?: boolean;
    verified?: boolean;
    role?: 'READER' | 'SELLER' | 'ADMIN';
  }[],
) {
  const updates: { id: string; role: string }[] = [];
  const factorsEnded: string[] = [];
  const failing = { sessions: false };
  let transactions = 0;
  const db: UserTable = {
    user: {
      findFirst: async ({ where }) => {
        const found = users.find((u) => u.email === where.email && !u.deleted);
        return found
          ? {
              id: found.id,
              createdAt: CREATED,
              emailVerifiedAt: found.verified === false ? null : VERIFIED,
              role: found.role ?? 'READER',
            }
          : null;
      },
    },
    // Writes land only when the whole transaction succeeds, as in Postgres.
    $transaction: async (run) => {
      transactions += 1;
      const pending = { updates: [] as { id: string; role: string }[], ended: [] as string[] };
      const result = await run({
        user: {
          update: async ({ where, data }) => {
            pending.updates.push({ id: where.id, role: data.role });
            return {};
          },
        },
        session: {
          updateMany: async ({ where }) => {
            if (failing.sessions) throw new Error('connection lost');
            pending.ended.push(where.userId);
            return { count: 1 };
          },
        },
      });
      updates.push(...pending.updates);
      factorsEnded.push(...pending.ended);
      return result;
    },
  };
  return { db, updates, factorsEnded, failing, transactions: () => transactions };
}

describe('grant-role (admin:grant / seller:grant)', () => {
  it('sets the role on the existing account, matching the email case-insensitively', async () => {
    const { db, updates } = table([{ id: 'u1', email: 'aicha@example.com' }]);
    expect(await grantRole(db, '  AICHA@example.com ', 'ADMIN')).toEqual({
      ok: true,
      account: {
        id: 'u1',
        createdAt: CREATED,
        emailVerifiedAt: VERIFIED,
        role: 'READER',
      },
    });
    expect(updates).toEqual([{ id: 'u1', role: 'ADMIN' }]);
  });

  it('a role that changes ends the second factor of every session; granting the same role again does not (story 10-07, review 4)', async () => {
    const { db, factorsEnded } = table([{ id: 'u1', email: 'aicha@example.com', role: 'ADMIN' }]);
    await grantRole(db, 'aicha@example.com', 'ADMIN');
    expect(factorsEnded).toEqual([]);
    await grantRole(db, 'aicha@example.com', 'READER', { allowDowngrade: true });
    expect(factorsEnded).toEqual(['u1']);
  });

  it('the role and the end of the second factor are one transaction: a failure on the sessions writes neither (story 10-07, review 5)', async () => {
    const { db, updates, factorsEnded, failing, transactions } = table([{ id: 'u1', email: 'aicha@example.com', role: 'ADMIN' }]);
    failing.sessions = true;
    await expect(grantRole(db, 'aicha@example.com', 'READER', { allowDowngrade: true })).rejects.toThrow('connection lost');
    expect(transactions()).toBe(1);
    expect(updates).toEqual([]);
    expect(factorsEnded).toEqual([]);
  });

  it('an unknown email exits non-zero and changes nothing', async () => {
    const { db, updates } = table([{ id: 'u1', email: 'aicha@example.com' }]);
    const lines: string[] = [];
    expect(
      await main(['admin', 'nobody@example.com'], db, (l) => lines.push(l)),
    ).toBe(1);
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

  it('logs the account id, creation date, verified status and previous → new role, never the email', async () => {
    const { db } = table([{ id: 'u1', email: 'aicha@example.com' }]);
    const lines: string[] = [];
    expect(
      await main(['seller', 'aicha@example.com'], db, (l) => lines.push(l)),
    ).toBe(0);
    expect(lines).toEqual([
      'Role READER → SELLER granted to account u1, created 2026-11-29T10:00:00.000Z, email verified 2026-11-29T10:05:00.000Z.',
    ]);
  });

  describe('ADMIN needs a verified email (a look-alike sign-up must not get the desk)', () => {
    it('refuses an unverified account, changes nothing, and says why without the email', async () => {
      const { db, updates } = table([
        { id: 'u1', email: 'founder@example.com', verified: false },
      ]);
      const lines: string[] = [];
      expect(
        await main(['admin', 'founder@example.com'], db, (l) => lines.push(l)),
      ).toBe(1);
      expect(updates).toEqual([]);
      expect(lines[0]).toBe(
        'Refused: account u1, created 2026-11-29T10:00:00.000Z, email NOT verified, current role READER. ADMIN needs a verified email.',
      );
      expect(lines.join('\n')).not.toContain('founder@example.com');
    });

    it('has no override since email confirmation shipped (story 02-04): --unverified is a bad call', async () => {
      const { db, updates } = table([
        { id: 'u1', email: 'founder@example.com', verified: false },
      ]);
      expect(
        await main(
          ['admin', '--unverified', 'founder@example.com'],
          db,
          () => {},
        ),
      ).toBe(2);
      expect(updates).toEqual([]);
    });

    it('SELLER and READER do not need a verified email', async () => {
      const { db, updates } = table([
        { id: 'u1', email: 'shop@example.com', verified: false },
      ]);
      expect(await main(['seller', 'shop@example.com'], db, () => {})).toBe(0);
      expect(await main(['reader', 'shop@example.com'], db, () => {})).toBe(0);
      expect(updates).toEqual([
        { id: 'u1', role: 'SELLER' },
        { id: 'u1', role: 'READER' },
      ]);
    });
  });

  describe('a grant that lowers the role needs --allow-downgrade (a typo must not demote an admin)', () => {
    it('refuses seller:grant on an admin, changes nothing, and names both roles', async () => {
      const { db, updates } = table([
        { id: 'u1', email: 'boss@example.com', role: 'ADMIN' },
      ]);
      const lines: string[] = [];
      expect(
        await main(['seller', 'boss@example.com'], db, (l) => lines.push(l)),
      ).toBe(1);
      expect(updates).toEqual([]);
      expect(lines[0]).toBe(
        'Refused: account u1, created 2026-11-29T10:00:00.000Z, email verified 2026-11-29T10:05:00.000Z, current role ADMIN. ADMIN → SELLER lowers the role.',
      );
      expect(lines.join('\n')).not.toContain('boss@example.com');
    });

    it('downgrades with the explicit flag, in any position', async () => {
      const { db, updates } = table([
        { id: 'u1', email: 'boss@example.com', role: 'ADMIN' },
      ]);
      const lines: string[] = [];
      expect(
        await main(
          ['reader', '--allow-downgrade', 'boss@example.com'],
          db,
          (l) => lines.push(l),
        ),
      ).toBe(0);
      expect(updates).toEqual([{ id: 'u1', role: 'READER' }]);
      expect(lines[0]).toMatch(/^Role ADMIN → READER granted to account u1/);
    });

    it('a same-rank or higher grant needs no flag', async () => {
      const { db, updates } = table([
        { id: 'u1', email: 'shop@example.com', role: 'SELLER' },
      ]);
      expect(await main(['seller', 'shop@example.com'], db, () => {})).toBe(0);
      expect(await main(['admin', 'shop@example.com'], db, () => {})).toBe(0);
      expect(updates).toEqual([
        { id: 'u1', role: 'SELLER' },
        { id: 'u1', role: 'ADMIN' },
      ]);
    });
  });

  it.each([
    [[]],
    [['owner', 'a@b.c']],
    // Object.prototype names are not roles.
    [['constructor', 'a@b.c']],
    [['__proto__', 'a@b.c']],
    [['toString', 'a@b.c']],
    [['hasOwnProperty', 'a@b.c']],
    [['admin']],
    [['admin', 'a@b.c', 'extra']],
    [['admin', '--unverified']],
    [['admin', '--force', 'a@b.c']],
  ])('a bad call %j exits 2 and changes nothing', async (argv) => {
    const { db, updates } = table([{ id: 'u1', email: 'a@b.c' }]);
    expect(await main(argv, db, () => {})).toBe(2);
    expect(updates).toEqual([]);
  });

  it('validates the call before opening the database: the factory runs only for a valid call', async () => {
    const { db } = table([{ id: 'u1', email: 'a@b.c' }]);
    const open = vi.fn(() => db);
    expect(await main(['owner', 'a@b.c'], open, () => {})).toBe(2);
    expect(open).not.toHaveBeenCalled();
    expect(await main(['seller', 'a@b.c'], open, () => {})).toBe(0);
    expect(open).toHaveBeenCalledOnce();
  });

  it('run as a script without DATABASE_URL, a bad call prints the usage and exits 2', () => {
    const script = fileURLToPath(new URL('./grant-role.ts', import.meta.url));
    const env = { ...process.env };
    delete env.DATABASE_URL;
    const run = spawnSync(
      process.execPath,
      ['--import', 'tsx', script, 'reader'],
      {
        env,
        encoding: 'utf8',
        timeout: 60_000,
      },
    );
    expect(run.stderr).not.toContain('DATABASE_URL is missing');
    expect(run.stdout).toContain('Usage: grant-role');
    expect(run.status).toBe(2);
  }, 60_000);
});
