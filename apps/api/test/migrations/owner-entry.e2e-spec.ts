import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20270101020000_owner_entry (story 08-16): what the owner records of MMGate's fees and of
 * their own withdrawals. The database refuses a row that is not one of the two, a second undo of a row,
 * and any change or removal, whoever writes (here: plain SQL, as the API's own role). The rollback
 * refuses once one row exists. On a scratch database of its own
 * (`<test db>_owner_entry_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20270101020000_owner_entry';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) => readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_owner_entry_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

type Row = { id: string; kind: 'FEE' | 'WITHDRAWAL'; amount: number; from: string | null; to: string | null; reverses: string | null; reason: string };
const FEE: Omit<Row, 'id'> = { kind: 'FEE', amount: 1362, from: '2026-01-01', to: '2026-01-15', reverses: null, reason: 'frais de la quinzaine' };
const WITHDRAWAL: Omit<Row, 'id'> = { kind: 'WITHDRAWAL', amount: 3000, from: null, to: null, reverses: null, reason: 'retrait du mois' };

describe(`migration ${MIGRATION}`, () => {
  const scratch = scratchUrl();
  let db: pg.Client;

  async function asAdmin(sql: string): Promise<void> {
    const admin = new pg.Client({ connectionString: scratch.admin });
    await admin.connect();
    try {
      await admin.query(sql);
    } finally {
      await admin.end();
    }
  }

  async function insert(row: Omit<Row, 'id'> & { id?: string }): Promise<string> {
    const id = row.id ?? randomUUID();
    await db.query(
      `INSERT INTO "OwnerEntry" ("id", "kind", "amountXaf", "periodFrom", "periodTo", "reversesId", "reason", "createdById", "createdAt")
       VALUES ($1, $2::"OwnerEntryKind", $3, $4, $5, $6, $7, gen_random_uuid(), now())`,
      [id, row.kind, row.amount, row.from, row.to, row.reverses, row.reason],
    );
    return id;
  }

  /** The rollback file through `psql`, as an operator runs it: what it said and how it ended. */
  const psql = (flags: string[]) => {
    const url = new URL(scratch.url);
    // The connection by the environment: no password on a command line, none in a failure's message.
    const env = { ...process.env, PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: scratch.name };
    const run = spawnSync('psql', ['-X', ...flags, '-f', `${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`], { env, encoding: 'utf8' });
    if (run.error) throw run.error;
    return { status: run.status, output: `${run.stdout}${run.stderr}` };
  };

  /** What the migration creates, as the database holds it now. */
  async function objects() {
    const names = async (sql: string) => (await db.query(sql)).rows.map((row) => row.name as string);
    return {
      tables: await names(`SELECT tablename AS name FROM pg_tables WHERE tablename = 'OwnerEntry'`),
      functions: await names(`SELECT proname AS name FROM pg_proc WHERE proname LIKE 'binah_owner_entry%' ORDER BY 1`),
      types: await names(`SELECT typname AS name FROM pg_type WHERE typname = 'OwnerEntryKind'`),
    };
  }
  const PRESENT = { tables: ['OwnerEntry'], functions: ['binah_owner_entry_check_reversal', 'binah_owner_entry_forbid_change'], types: ['OwnerEntryKind'] };
  const recordApplied = async () => {
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(`DELETE FROM "_prisma_migrations"`);
    await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES (gen_random_uuid()::text, 'stub', now(), $1, 1)`, [MIGRATION]);
  };
  const recorded = async () => (await db.query(`SELECT count(*)::int AS n FROM "_prisma_migrations"`)).rows[0].n as number;
  const rows = async () => (await db.query(`SELECT "id", "kind"::text AS "kind", "amountXaf", "periodFrom"::text, "periodTo"::text, "reversesId", "reason" FROM "OwnerEntry" ORDER BY "id"`)).rows;

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(migrationSql(MIGRATION));
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('on an empty table a plain « psql -f » removes everything, and the migration applies again', async () => {
    expect(await objects()).toEqual(PRESENT);
    await recordApplied();
    expect(psql([]).output).not.toMatch(/ERROR/);
    expect(await objects()).toEqual({ tables: [], functions: [], types: [] });
    expect(await recorded()).toBe(0);
    await db.query(migrationSql(MIGRATION));
    expect(await objects()).toEqual(PRESENT);
    expect(await rows()).toEqual([]);
  });

  it('takes a fee with its days, a withdrawal without, the bounds themselves, and one undo of each', async () => {
    const fee = await insert(FEE);
    const withdrawal = await insert(WITHDRAWAL);
    await insert({ ...WITHDRAWAL, amount: 1, reason: 'x'.repeat(10) });
    await insert({ ...WITHDRAWAL, amount: 100_000_000, reason: 'é'.repeat(300) });
    // One day is a period.
    await insert({ ...FEE, from: '2026-02-01', to: '2026-02-01' });
    await insert({ ...FEE, reverses: fee, reason: 'tapée par erreur' });
    await insert({ ...WITHDRAWAL, reverses: withdrawal, reason: 'retrait jamais fait' });
    expect(await rows()).toHaveLength(7);
  });

  it.each<[string, Partial<Row>, RegExp]>([
    ['an amount of 0', { ...WITHDRAWAL, amount: 0 }, /OwnerEntry_amount/],
    ['a negative amount', { ...WITHDRAWAL, amount: -3000 }, /OwnerEntry_amount/],
    ['an amount above 100 000 000', { ...WITHDRAWAL, amount: 100_000_001 }, /OwnerEntry_amount/],
    ['a fee without days', { ...FEE, from: null, to: null }, /OwnerEntry_period_of_fee/],
    ['a fee without its last day', { ...FEE, to: null }, /OwnerEntry_period_of_fee/],
    ['a fee without its first day', { ...FEE, from: null }, /OwnerEntry_period_of_fee/],
    ['a withdrawal with days', { ...WITHDRAWAL, from: '2026-03-01', to: '2026-03-02' }, /OwnerEntry_period_of_fee/],
    ['days backwards', { ...FEE, from: '2026-03-15', to: '2026-03-14' }, /OwnerEntry_period_order/],
    ['a reason of 9 characters', { ...WITHDRAWAL, reason: 'x'.repeat(9) }, /OwnerEntry_reason/],
    ['a reason of 301 characters', { ...WITHDRAWAL, reason: 'x'.repeat(301) }, /OwnerEntry_reason/],
  ])('refuses %s written directly', async (_, row, refusal) => {
    const kept = await rows();
    await expect(insert({ ...WITHDRAWAL, ...row })).rejects.toThrow(refusal);
    expect(await rows()).toEqual(kept);
  });

  it('refuses a second undo of a row, the undo of an undo, and an undo that is not its row’s copy', async () => {
    const first = await insert({ ...FEE, from: '2026-04-01', to: '2026-04-07' });
    const row = { ...FEE, from: '2026-04-01', to: '2026-04-07', reverses: first };
    const kept = async () => (await rows()).length;
    const n = await kept();
    for (const other of [{ amount: 1363 }, { from: '2026-04-02' }, { to: '2026-04-06' }, { kind: 'WITHDRAWAL' as const, from: null, to: null }])
      await expect(insert({ ...row, ...other }), JSON.stringify(other)).rejects.toThrow(/An owner entry is undone by its own kind, amount and days/);
    await expect(insert({ ...row, reverses: randomUUID() })).rejects.toThrow(/An owner entry is undone by its own kind, amount and days/);
    const own = randomUUID();
    await expect(insert({ ...row, id: own, reverses: own })).rejects.toThrow(/An owner entry is undone by its own kind, amount and days/);
    expect(await kept()).toBe(n);

    const undo = await insert(row);
    await expect(insert(row)).rejects.toThrow(/OwnerEntry_reversesId_key/);
    await expect(insert({ ...row, reverses: undo })).rejects.toThrow(/An owner entry is undone by its own kind, amount and days/);
    expect(await kept()).toBe(n + 1);
  });

  it('refuses every UPDATE, DELETE and TRUNCATE', async () => {
    const kept = await rows();
    expect(kept.length).toBeGreaterThan(0);
    const refused = /Owner entries are append-only/;
    for (const sql of [`UPDATE "OwnerEntry" SET "amountXaf" = 1`, `UPDATE "OwnerEntry" SET "reason" = 'une autre raison'`, `DELETE FROM "OwnerEntry"`, `TRUNCATE "OwnerEntry"`, `TRUNCATE "OwnerEntry" CASCADE`])
      await expect(db.query(sql), sql).rejects.toThrow(refused);
    expect(await rows()).toEqual(kept);
  });

  it('once a row exists, the rollback refuses however psql is called, and changes nothing', async () => {
    await recordApplied();
    const kept = await rows();
    for (const flags of [[], ['-v', 'ON_ERROR_STOP=1', '-1']]) expect(psql(flags).output).toMatch(/Rollback refused/);
    expect(await objects()).toEqual(PRESENT);
    expect(await rows()).toEqual(kept);
    expect(await recorded()).toBe(1);
  });
});
