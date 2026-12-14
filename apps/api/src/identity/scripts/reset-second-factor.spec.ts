import { main, resetSecondFactor, type SecondFactorTables, type SecondFactorWrites } from './reset-second-factor.js';

const CREATED = new Date('2026-12-01T10:00:00.000Z');

/** An in-memory account with its factor, codes and sessions: the unit tests never reach a database. */
function world(users: { id: string; email: string; deleted?: boolean; codes?: number; liveSessions?: number }[]) {
  const state = {
    factors: new Set(users.filter((u) => u.codes !== undefined).map((u) => u.id)),
    codes: new Map(users.map((u) => [u.id, u.codes ?? 0])),
    sessions: new Map(users.map((u) => [u.id, u.liveSessions ?? 0])),
    sessionWrites: [] as unknown[],
    journal: [] as unknown[],
    transactions: 0,
  };
  const tx: SecondFactorWrites = {
    secondFactor: { deleteMany: async ({ where }) => ({ count: state.factors.delete(where.userId) ? 1 : 0 }) },
    recoveryCode: {
      deleteMany: async ({ where }) => {
        const count = state.codes.get(where.userId) ?? 0;
        state.codes.set(where.userId, 0);
        return { count };
      },
    },
    session: {
      updateMany: async (args) => {
        const { where } = args;
        state.sessionWrites.push(args);
        const count = state.sessions.get(where.userId) ?? 0;
        state.sessions.set(where.userId, 0);
        return { count };
      },
    },
    auditEntry: { create: async ({ data }) => state.journal.push(data) },
  };
  const db: SecondFactorTables = {
    user: {
      findFirst: async ({ where }) => {
        const found = users.find((u) => u.email === where.email && !u.deleted);
        return found ? { id: found.id, createdAt: CREATED, role: 'ADMIN' } : null;
      },
    },
    $transaction: async (run) => {
      state.transactions += 1;
      return run(tx as never);
    },
  };
  return { db, state };
}

describe('reset-second-factor (story 10-07)', () => {
  it('removes the factor and the recovery codes, signs out every live session, and journals it, in one transaction (review 5)', async () => {
    const { db, state } = world([{ id: 'u1', email: 'owner@example.com', codes: 7, liveSessions: 2 }]);
    expect(await resetSecondFactor(db, '  OWNER@example.com ')).toEqual({
      ok: true,
      account: { id: 'u1', createdAt: CREATED, role: 'ADMIN' },
      hadFactor: true,
      sessionsRevoked: 2,
      recoveryCodesRemoved: 7,
    });
    expect(state.factors.has('u1')).toBe(false);
    expect(state.codes.get('u1')).toBe(0);
    expect(state.sessions.get('u1')).toBe(0);
    expect(state.sessionWrites).toEqual([
      { where: { userId: 'u1', revokedAt: null }, data: { revokedAt: expect.any(Date), secondFactorAt: null } },
    ]);
    expect(state.transactions).toBe(1);
    expect(state.journal).toEqual([
      {
        actorId: '00000000-0000-0000-0000-000000000000',
        action: 'SECOND_FACTOR_RESET',
        subjectType: 'User',
        subjectId: 'u1',
        reason: 'reset-second-factor (server script)',
        after: { sessionsRevoked: 2, recoveryCodesRemoved: 7 },
      },
    ]);
  });

  it('an unknown or deleted email changes nothing and exits 1', async () => {
    const { db, state } = world([{ id: 'u1', email: 'gone@example.com', deleted: true, codes: 3 }]);
    const lines: string[] = [];
    expect(await main(['gone@example.com'], db, (l) => lines.push(l))).toBe(1);
    expect(lines).toEqual(['No account with this email: nothing changed.']);
    expect(state.transactions).toBe(0);
    expect(state.codes.get('u1')).toBe(3);
  });

  it('logs the account id and what was removed, tells to change the password and how to lift a lock, never the email; exits 0', async () => {
    const { db } = world([{ id: 'u1', email: 'owner@example.com', codes: 10, liveSessions: 1 }]);
    const lines: string[] = [];
    expect(await main(['owner@example.com'], db, (l) => lines.push(l))).toBe(0);
    expect(lines.join('\n')).toContain('account u1');
    expect(lines.join('\n')).toContain('10 recovery codes removed');
    expect(lines.join('\n')).toContain('1 sessions signed out');
    expect(lines.join('\n')).toContain('change the password');
    expect(lines.join('\n')).toContain('restart the API');
    expect(lines.join('\n')).not.toContain('owner@');
  });

  it('a bad call prints the usage, exits 2, and never builds the database client', async () => {
    for (const argv of [[], ['a@example.com', 'b@example.com'], ['--help']]) {
      const lines: string[] = [];
      let built = false;
      expect(
        await main(argv, () => {
          built = true;
          return world([]).db;
        }, (l) => lines.push(l)),
      ).toBe(2);
      expect(lines).toEqual(['Usage: reset-second-factor <email>']);
      expect(built).toBe(false);
    }
  });
});
