import pg from 'pg';

/**
 * Two writes made to block each other (story 15-11): a session holds the keys of the work of
 * `bookId`, `write` starts and waits for them, then the session asks for a row `write` already
 * holds (`row`, a `SELECT … FOR UPDATE`). Postgres breaks the cycle against the session that
 * detects it first: this one waits longer (`deadlock_timeout`, a superuser's setting), so `write`'s
 * transaction is the one cancelled. The session then commits, and the answer of `write` (run again
 * by the service, or not) is answered. `victimWasTheWrite` says the session's statement went
 * through, so the cycle was broken against the write.
 */
export async function forcedDeadlock<T>(
  bookId: string,
  row: { sql: string; params: unknown[] },
  write: () => Promise<T>,
): Promise<{ answer: T; victimWasTheWrite: boolean }> {
  const session = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await session.connect();
  try {
    await session.query(`SET deadlock_timeout = '10s'`);
    await session.query('BEGIN');
    await session.query('SELECT public.binah_lock_works(ARRAY[$1]::uuid[], NULL, NULL)', [bookId]);
    const answering = write();
    await waiter(session);
    const taken = await session.query(row.sql, row.params).then(
      () => true,
      () => false,
    );
    await session.query(taken ? 'COMMIT' : 'ROLLBACK');
    return { answer: await answering, victimWasTheWrite: taken };
  } finally {
    await session.end();
  }
}

/** Waits until a transaction waits for one of the works' keys (advisory class 506). */
async function waiter(session: pg.Client): Promise<void> {
  for (let attempt = 0; attempt < 250; attempt++) {
    const { rows } = await session.query<{ waiting: number }>(
      `SELECT count(*)::int AS "waiting" FROM pg_locks WHERE "locktype" = 'advisory' AND "classid" = 506 AND NOT "granted"`,
    );
    if (rows[0]!.waiting > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('Nothing waited for the works’ keys');
}
