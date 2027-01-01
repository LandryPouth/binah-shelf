import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migrations 20270101100000_payouts and 20270101100100_payout_notifications (story 08-06, criterion
 * 17): in plain SQL the database refuses a second payout for one shop and one day, a second unfinished
 * one, a changed shop, day, amount, number or disbursement, a final row reopened, and a paid part that
 * does not fit the status; the rollbacks, run by a plain `psql -f`, refuse while one payout exists and
 * else remove everything. On a scratch database of its own (`<test db>_payouts_migration_test`),
 * emptied by its schema and built by replaying every migration before these.
 */
const MIGRATION = '20270101100000_payouts';
const NOTIFICATIONS = '20270101100100_payout_notifications';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) => readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
const rollbackOf = (name: string) => `${PRISMA_DIR}rollbacks/${name}.down.sql`;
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_payouts_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const STORE = '00000000-0000-4000-8000-000000000861';
const OTHER = '00000000-0000-4000-8000-000000000862';
const NUMBER = '00000000-0000-4000-8000-000000000863';

describe(`migration ${MIGRATION}`, () => {
  const scratch = scratchUrl();
  let db: pg.Client;

  const rows = async (sql: string) => (await db.query(sql)).rows as Record<string, unknown>[];

  const disbursement = async () => {
    const [row] = await rows(
      `INSERT INTO "Disbursement" ("id", "kind", "originId", "operator", "msisdn", "amountXaf", "nextStepAt", "triesFrom", "updatedAt")
       VALUES (gen_random_uuid(), 'SHOP', gen_random_uuid(), 'MTN', '671731400', 14000, now(), now(), now()) RETURNING "id"`,
    );
    return row!.id as string;
  };

  type Values = { store?: string; day?: string; amount?: number; status?: string; reason?: string | null; paid?: number; ended?: boolean; cleared?: boolean; disbursement?: string };
  const insert = async (values: Values = {}) => {
    const { store = STORE, day = '2027-01-04', amount = 14_000, status = 'QUEUED', reason = null, paid = 0, ended = false, cleared = false } = values;
    const [row] = await rows(
      `INSERT INTO "Payout" ("id", "storeId", "day", "amountXaf", "payoutNumberId", "disbursementId", "status", "reason", "paidXaf", "endedAt", "numberClearedAt")
       VALUES (gen_random_uuid(), '${store}', '${day}', ${amount}, '${NUMBER}', '${values.disbursement ?? (await disbursement())}', '${status}', ${reason === null ? 'NULL' : `'${reason}'`}, ${paid}, ${ended ? 'now()' : 'NULL'}, ${cleared ? 'now()' : 'NULL'}) RETURNING "id"`,
    );
    return row!.id as string;
  };
  const set = (id: string, assignments: string) => db.query(`UPDATE "Payout" SET ${assignments} WHERE "id" = '${id}'`);
  const empty = () => db.query('DELETE FROM "Payout"; DELETE FROM "Disbursement"');

  /** The rollback as the runbook would run it by mistake: a plain `psql -f`, without `ON_ERROR_STOP`. */
  function rollback(name: string): string {
    const url = new URL(scratch.url);
    const run = spawnSync('psql', ['-X', '-q', '-f', rollbackOf(name)], {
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
    if (run.error) throw run.error;
    return run.stderr;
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
    await db.query(PRISMA_MIGRATIONS_TABLE);
    for (const [id, slug] of [[STORE, 'page-237'], [OTHER, 'la-plume']]) await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${id}', '${slug}', '${slug}', 'Bastos', now())`);
    await db.query(`INSERT INTO "PayoutNumber" ("id", "storeId", "operator", "msisdn", "updatedAt") VALUES ('${NUMBER}', '${STORE}', 'MTN', '671731400', now())`);
    for (const name of [MIGRATION, NOTIFICATIONS]) {
      await db.query(migrationSql(name));
      await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "migration_name") VALUES (gen_random_uuid(), 'x', '${name}')`);
    }
  }, 180_000);

  beforeEach(() => empty());

  afterAll(async () => {
    await db?.end();
  });

  it('the notification kinds exist, and adding them again changes nothing', async () => {
    await db.query(migrationSql(NOTIFICATIONS));
    const kinds = (await rows(`SELECT unnest(enum_range(NULL::"NotificationKind"))::text AS kind`)).map(({ kind }) => kind);
    expect(kinds).toEqual(expect.arrayContaining(['PAYOUT_SENT', 'PAYOUT_NUMBER_REFUSED']));
  });

  it('criterion 17: one payout per shop and day, one unfinished per shop, one per disbursement', async () => {
    const first = await insert();
    await expect(insert()).rejects.toThrow(/Payout_storeId_day_key|Payout_one_unfinished/);
    for (const [status, reason] of [['QUEUED', null], ['HELD', 'ORIGIN_REFUSED'], ['UNKNOWN', null]] as const) {
      await set(first, `"status" = '${status}', "reason" = ${reason ? `'${reason}'` : 'NULL'}`);
      await expect(insert({ day: '2027-01-05' })).rejects.toThrow(/Payout_one_unfinished/);
    }
    await insert({ store: OTHER });
    // Final: the next day's payout is allowed, a second one of the same day never.
    await set(first, `"status" = 'FAILED', "reason" = 'REFUSED', "endedAt" = now()`);
    await expect(insert()).rejects.toThrow(/Payout_storeId_day_key/);
    const [{ disbursementId }] = (await rows(`SELECT "disbursementId" FROM "Payout" WHERE "id" = '${first}'`)) as [{ disbursementId: string }];
    await expect(insert({ day: '2027-01-05', disbursement: disbursementId })).rejects.toThrow(/Payout_disbursementId_key/);
    await expect(insert({ day: '2027-01-05', disbursement: '00000000-0000-4000-8000-000000000869' })).rejects.toThrow(/Payout_disbursementId_fkey/);
    await insert({ day: '2027-01-05' });
  });

  it('criterion 17: the amounts, and a paid part that fits the status', async () => {
    for (const amount of [499, 0, -1, 500_001]) await expect(insert({ amount })).rejects.toThrow(/Payout_amount_range/);
    await expect(insert({ status: 'PAID', ended: true, paid: 13_999 })).rejects.toThrow(/Payout_paid/);
    await expect(insert({ status: 'PAID', ended: true, paid: 0 })).rejects.toThrow(/Payout_paid/);
    await expect(insert({ status: 'FAILED', reason: 'REFUSED', ended: true, paid: 14_000 })).rejects.toThrow(/Payout_paid/);
    await expect(insert({ status: 'FAILED', reason: 'REFUSED', ended: true, paid: -1 })).rejects.toThrow(/Payout_paid/);
    await expect(insert({ status: 'QUEUED', paid: 1 })).rejects.toThrow(/Payout_paid/);
    await expect(insert({ status: 'HELD', reason: 'NOT_SENT', paid: 5000 })).rejects.toThrow(/Payout_paid/);
    await expect(insert({ status: 'HELD' })).rejects.toThrow(/Payout_reason/);
    await expect(insert({ status: 'UNKNOWN', reason: 'NOT_SENT' })).rejects.toThrow(/Payout_reason/);
    await expect(insert({ status: 'FAILED', ended: true })).rejects.toThrow(/Payout_reason/);
    await expect(insert({ status: 'PAID', paid: 14_000 })).rejects.toThrow(/Payout_ended/);
    await expect(insert({ ended: true })).rejects.toThrow(/Payout_ended/);
    await expect(insert({ cleared: true })).rejects.toThrow(/Payout_number_cleared/);
    await expect(insert({ status: 'FAILED', reason: 'REFUSED', ended: true, cleared: true })).rejects.toThrow(/Payout_number_cleared/);
    await insert({ amount: 500 });
    await insert({ store: OTHER, amount: 500_000, status: 'PAID', paid: 500_000, ended: true });
    await insert({ day: '2027-01-03', status: 'FAILED', reason: 'BAD_NUMBER', paid: 13_999, ended: true, cleared: true });
  });

  it('criterion 17: what was decided never changes, and a final one is not reopened', async () => {
    const id = await insert();
    const other = await disbursement();
    const changes = [
      `"storeId" = '${OTHER}'`,
      `"day" = '2027-01-09'`,
      `"amountXaf" = 13000`,
      `"payoutNumberId" = gen_random_uuid()`,
      `"disbursementId" = '${other}'`,
      `"createdAt" = now() + interval '1 day'`,
      `"id" = gen_random_uuid()`,
    ];
    for (const change of changes) await expect(set(id, change)).rejects.toThrow(/Payout_frozen/);
    await set(id, `"status" = 'HELD', "reason" = 'NOT_SENT'`);
    await set(id, `"status" = 'PAID', "reason" = NULL, "paidXaf" = 14000, "endedAt" = now()`);
    for (const change of [`"status" = 'QUEUED', "paidXaf" = 0, "endedAt" = NULL`, `"status" = 'FAILED', "reason" = 'REFUSED', "paidXaf" = 0`, `"endedAt" = now() + interval '1 day'`])
      await expect(set(id, change)).rejects.toThrow(/Payout_final/);

    const failed = await insert({ store: OTHER, status: 'FAILED', reason: 'BAD_NUMBER', ended: true });
    for (const change of [`"reason" = 'REFUSED'`, `"paidXaf" = 1`, `"status" = 'QUEUED', "reason" = NULL, "endedAt" = NULL`]) await expect(set(failed, change)).rejects.toThrow(/Payout_final/);
    // 08-19: the owner says the number is good.
    await set(failed, `"numberClearedAt" = now()`);
  });

  it('the rollbacks refuse while a payout exists, else remove the table and their own rows', async () => {
    await insert();
    expect(rollback(MIGRATION)).toMatch(/Payout has rows/);
    expect(await rows(`SELECT count(*)::int AS n FROM "Payout"`)).toEqual([{ n: 1 }]);
    await empty();
    expect(rollback(NOTIFICATIONS)).toBe('');
    expect(rollback(MIGRATION)).toBe('');
    expect(await rows(`SELECT to_regclass('"Payout"') AS "table", to_regtype('"PayoutStatus"') AS "type", to_regproc('"Payout_guard"') AS "guard"`)).toEqual([{ table: null, type: null, guard: null }]);
    expect(await rows(`SELECT "migration_name" FROM "_prisma_migrations"`)).toEqual([]);
    await db.query(migrationSql(MIGRATION));
    await db.query(migrationSql(NOTIFICATIONS));
  });
});
