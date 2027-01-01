import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20270101010000_reconciliation_run (story 08-09): a new table only; in plain SQL the
 * database refuses a run with neither verdict nor failure, with a verdict and no figures or a wrong
 * difference, and a second run for one night; the rollback, run by a plain `psql -f`, removes it and
 * can run twice. On a scratch database of its own (`<test db>_reconciliation_migration_test`),
 * emptied by its schema and built by replaying every migration before this one.
 */
const MIGRATION = '20270101010000_reconciliation_run';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) => readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
const ROLLBACK = `${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`;
const before = readdirSync(`${PRISMA_DIR}migrations`, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name < MIGRATION)
  .map((entry) => entry.name)
  .sort();

const PRISMA_MIGRATIONS_TABLE = `CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
  "id" VARCHAR(36) PRIMARY KEY, "checksum" VARCHAR(64) NOT NULL, "finished_at" TIMESTAMPTZ,
  "migration_name" VARCHAR(255) NOT NULL, "logs" TEXT, "rolled_back_at" TIMESTAMPTZ,
  "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(), "applied_steps_count" INTEGER NOT NULL DEFAULT 0)`;

function scratchUrl(): { url: string; admin: string; name: string } {
  const url = new URL(testDatabaseUrl());
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_reconciliation_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

describe(`migration ${MIGRATION}`, () => {
  const scratch = scratchUrl();
  let db: pg.Client;

  const rows = async (sql: string) => (await db.query(sql)).rows as Record<string, unknown>[];
  const tables = async () => (await rows(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`)).map((row) => row.tablename as string);
  const types = async () => (await rows(`SELECT typname FROM pg_type WHERE typname LIKE 'Reconciliation%' AND typtype = 'e' ORDER BY 1`)).map((row) => row.typname as string);

  const FIGURES = { soldeXaf: '13690', cashXaf: '15690', paidNotBookedXaf: '0', inFlightOutXaf: '0', inFlightInXaf: '0', feeMaxXaf: '471', differenceXaf: '-2000' };
  const run = (columns: Record<string, string>) => {
    const all = { id: 'gen_random_uuid()', kind: `'NIGHTLY'`, day: `'2027-03-02'`, gaps: `'{}'`, updatedAt: 'now()', ...columns };
    return db.query(`INSERT INTO "ReconciliationRun" (${Object.keys(all).map((c) => `"${c}"`).join(', ')}) VALUES (${Object.values(all).join(', ')})`);
  };

  /** The rollback as the runbook runs it: a plain `psql -f`. */
  function rollback(): string {
    const url = new URL(scratch.url);
    const done = spawnSync('psql', ['-X', '-q', '-f', ROLLBACK], {
      encoding: 'utf8',
      // In the environment, never on the command line: the password would show in a process list.
      env: {
        ...process.env,
        PGHOST: url.hostname,
        PGPORT: url.port || '5432',
        PGUSER: decodeURIComponent(url.username),
        PGPASSWORD: decodeURIComponent(url.password),
        PGDATABASE: scratch.name,
      },
    });
    if (done.error) throw done.error;
    return done.stderr;
  }

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: scratch.admin });
    await admin.connect();
    try {
      const there = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [scratch.name]);
      if (there.rowCount === 0) await admin.query(`CREATE DATABASE "${scratch.name}"`);
    } finally {
      await admin.end();
    }
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    for (const name of before) await db.query(migrationSql(name));
  }, 180_000);

  afterAll(async () => {
    await db?.end();
  });

  it('adds its table and types, and touches nothing else', async () => {
    const shape = () => rows(`SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = 'public' AND table_name <> 'ReconciliationRun' ORDER BY 1, 2`);
    const [tablesBefore, shapeBefore] = [await tables(), await shape()];
    await db.query(migrationSql(MIGRATION));
    expect(await tables()).toEqual([...tablesBefore, 'ReconciliationRun'].sort());
    expect(await shape()).toEqual(shapeBefore);
    expect(await types()).toEqual(['ReconciliationKind', 'ReconciliationVerdict']);
  });

  it('refuses a run that says neither what it saw nor why it saw nothing', async () => {
    await expect(run({})).rejects.toThrow(/ReconciliationRun_verdict_or_failure/);
    await expect(run({ failure: `'MOVING'`, verdict: `'MATCH'`, ...FIGURES })).rejects.toThrow(/ReconciliationRun_verdict_or_failure/);
    await expect(run({ failure: `'OTHER'` })).rejects.toThrow(/ReconciliationRun_failure/);
  });

  it('refuses a verdict without its figures, or with a difference they do not give', async () => {
    const { feeMaxXaf: _, ...six } = FIGURES;
    await expect(run({ verdict: `'DRIFT'`, ...six })).rejects.toThrow(/ReconciliationRun_figures/);
    await expect(run({ verdict: `'DRIFT'`, ...FIGURES, differenceXaf: '-1999' })).rejects.toThrow(/ReconciliationRun_difference/);
  });

  it('keeps one run a night, and any number by hand', async () => {
    await run({ verdict: `'DRIFT'`, ...FIGURES });
    await expect(run({ failure: `'UNREACHABLE'` })).rejects.toThrow(/ReconciliationRun_one_a_night/);
    await run({ failure: `'UNREACHABLE'`, day: `'2027-03-03'` });
    await run({ failure: `'UNREACHABLE'`, kind: `'BY_HAND'` });
    await run({ failure: `'UNREACHABLE'`, kind: `'BY_HAND'` });
  });

  it('the rollback removes it with its rows, twice over, and the migration applies again', async () => {
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "migration_name") VALUES ('1', 'x', '${MIGRATION}'), ('2', 'x', 'another')`);
    expect(rollback()).toBe('');
    expect(await tables()).not.toContain('ReconciliationRun');
    expect(await types()).toEqual([]);
    expect(await rows(`SELECT "migration_name" FROM "_prisma_migrations"`)).toEqual([{ migration_name: 'another' }]);
    // A second run finds nothing: it says so in notices, not errors.
    expect(rollback()).not.toContain('ERROR');
    await db.query(migrationSql(MIGRATION));
    await run({ failure: `'UNREACHABLE'` });
  });
});
