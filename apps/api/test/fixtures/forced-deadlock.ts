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

/**
 * A change made under `write`'s feet (story 15-13): a session holds the key of the work of `bookId`,
 * `write` starts, and once it waits for that key the session runs `change` and commits. The work's
 * "Book" row must be free then (the one lock order): a write that had locked it would deadlock with
 * the change and pass on its second run. Answers what `write` answers, having read the change.
 */
export async function changedWhileKeyHeld<T>(bookId: string, change: { sql: string; params: unknown[] }, write: () => Promise<T>): Promise<T> {
  const session = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await session.connect();
  try {
    await session.query('BEGIN');
    await session.query('SELECT public.binah_lock_works(ARRAY[$1]::uuid[], NULL, NULL)', [bookId]);
    const answering = write();
    await waiter(session);
    await session.query(rowFree, [bookId]);
    await session.query(change.sql, change.params);
    await session.query('COMMIT');
    return await answering;
  } finally {
    await session.end();
  }
}

/**
 * A printing renamed twice under `write`'s feet (story 15-13): a session holds the key of `title`
 * and gives it to the printing `bookId` once `write` waits for it; a second session, queued on that
 * printing's id, takes it at that commit and, once `write` waits for it too, renames the printing
 * back to `was`, its row still free (not locked by `write` before its id). Answers what `write` answers.
 */
export async function namedThenUnnamed<T>(bookId: string, names: { title: string; was: string; author: string }, write: () => Promise<T>): Promise<T> {
  const [first, second] = [new pg.Client({ connectionString: process.env.DATABASE_URL }), new pg.Client({ connectionString: process.env.DATABASE_URL })];
  await Promise.all([first.connect(), second.connect()]);
  const rename = 'UPDATE "Book" SET "title" = $2 WHERE "id" = $1';
  try {
    await first.query('BEGIN');
    await first.query('SELECT public.binah_lock_works(ARRAY[$1]::uuid[], $2, $3)', [bookId, names.title, names.author]);
    const answering = write();
    await waiter(first);
    await second.query('BEGIN');
    const locked = second.query('SELECT public.binah_lock_works(ARRAY[$1]::uuid[], NULL, NULL)', [bookId]);
    await waiter(first, 2);
    await first.query(rename, [bookId, names.title]);
    await first.query('COMMIT');
    await locked;
    await waiter(second);
    await second.query(rowFree, [bookId]);
    await second.query(rename, [bookId, names.was]);
    await second.query('COMMIT');
    return await answering;
  } finally {
    await Promise.all([first.end(), second.end()]);
  }
}

/**
 * The one lock order (story 15-11), seen from the write: a session holds the key of the work of
 * `bookId`, `write` starts, and once it waits for that key the session asks for the work's "Book"
 * row (`FOR UPDATE NOWAIT`). Free: the write took the key before it locked or wrote that row. The
 * session then ends and the write goes on; answers its answer and `bookRowFree`. `probe`: another row
 * to ask for in its place (a title, `NOWAIT`: story 15-12, the key before any alias).
 */
export async function whileWorkKeyHeld<T>(
  bookId: string,
  write: () => Promise<T>,
  probe: { sql: string; params: unknown[] } = { sql: rowFree, params: [bookId] },
): Promise<{ answer: T; bookRowFree: boolean }> {
  const session = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await session.connect();
  try {
    await session.query('BEGIN');
    await session.query('SELECT public.binah_lock_works(ARRAY[$1]::uuid[], NULL, NULL)', [bookId]);
    const answering = write();
    await waiter(session);
    const bookRowFree = await session.query(probe.sql, probe.params).then(
      () => true,
      () => false,
    );
    await session.query('ROLLBACK');
    return { answer: await answering, bookRowFree };
  } finally {
    await session.end();
  }
}

/** Refused at once while another transaction holds the row. */
const rowFree = 'SELECT 1 FROM "Book" WHERE "id" = $1 FOR UPDATE NOWAIT';

/** Waits until `count` transactions wait for the works' keys (advisory class 506) `session` holds (10 s at most). */
async function waiter(session: pg.Client, count = 1): Promise<void> {
  for (let attempt = 0; attempt < 500; attempt++) {
    const { rows } = await session.query<{ waiting: number }>(
      `SELECT count(*)::int AS "waiting" FROM pg_locks
       WHERE "locktype" = 'advisory' AND "classid" = 506 AND NOT "granted" AND pg_backend_pid() = ANY (pg_blocking_pids("pid"))`,
    );
    if (rows[0]!.waiting >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('Nothing waited for the works’ keys');
}

/**
 * A write made to lose a deadlock on a row (story 15-12): a session holds `row` (a `SELECT … FOR
 * UPDATE`), `write` starts, holds the key of the work of `bookId` and waits for that row; then the
 * session asks for the key. This session waits longer (`deadlock_timeout`), so `write`'s transaction
 * is the one cancelled. The session then commits, and the answer of `write` (run again by the
 * service, or not) is answered.
 */
export async function deadlockedOnRow<T>(bookId: string, row: { sql: string; params: unknown[] }, write: () => Promise<T>): Promise<T> {
  const session = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await session.connect();
  try {
    await session.query(`SET deadlock_timeout = '10s'`);
    await session.query('BEGIN');
    await session.query(row.sql, row.params);
    const answering = write();
    await blockedOnRow(session);
    await session.query('SELECT public.binah_lock_works(ARRAY[$1]::uuid[], NULL, NULL)', [bookId]);
    await session.query('COMMIT');
    return await answering;
  } finally {
    await session.end();
  }
}

/** Waits until a transaction waits for a row `session` holds (10 s at most). */
async function blockedOnRow(session: pg.Client): Promise<void> {
  for (let attempt = 0; attempt < 500; attempt++) {
    const { rows } = await session.query<{ waiting: number }>(
      `SELECT count(*)::int AS "waiting" FROM pg_locks
       WHERE "locktype" <> 'advisory' AND NOT "granted" AND pg_backend_pid() = ANY (pg_blocking_pids("pid"))`,
    );
    if (rows[0]!.waiting > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('Nothing waited for the row');
}
