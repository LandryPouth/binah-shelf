import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261231120000_order_service_fees (story 08-03): every order gets the rates and fees of
 * « Frais de service », NOT NULL without a default. An order of before keeps its total and its
 * shop's share: the commission stays on the shop, nothing on the reader. The rollback refuses once a
 * reader has been charged a fee. On a scratch database of its own
 * (`<test db>_order_fees_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20261231120000_order_service_fees';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) => readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
const rollbackSql = (name: string) => readFileSync(`${PRISMA_DIR}rollbacks/${name}.down.sql`, 'utf8');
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_order_fees_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000000831';
const STORE = '00000000-0000-4000-8000-000000000832';

/** The orders of before: status, books, delivery, copied rate (null: never paid through `markPaid`), and what the backfill must write. */
const OLD_ORDERS = [
  { ref: 'BNH-3112-0001', status: 'PAID', books: 11_800, delivery: 2_000, rate: 1000, kept: 1000, shopFee: 1_180, share: 12_620 },
  { ref: 'BNH-3112-0002', status: 'PAID', books: 4_995, delivery: 0, rate: null, kept: 1000, shopFee: 500, share: 4_495 },
  { ref: 'BNH-3112-0003', status: 'PENDING_PAYMENT', books: 4_994, delivery: 500, rate: null, kept: 1000, shopFee: 499, share: 4_995 },
  { ref: 'BNH-3112-0004', status: 'CANCELLED', books: 13_000, delivery: 1_000, rate: null, kept: 1000, shopFee: 1_300, share: 12_700 },
  { ref: 'BNH-3112-0005', status: 'HANDED_OVER', books: 13_005, delivery: 0, rate: 800, kept: 800, shopFee: 1_040, share: 11_965 },
  // 3 000 000 × 1 000 overflows an int: the backfill works in bigint.
  { ref: 'BNH-3112-0006', status: 'PENDING_PAYMENT', books: 3_000_000, delivery: 0, rate: null, kept: 1000, shopFee: 300_000, share: 2_700_000 },
];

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

  async function runInOneTransaction(sql: string): Promise<void> {
    await db.query('BEGIN');
    try {
      await db.query(sql);
      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    }
  }

  const recordApplied = async () => {
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES (gen_random_uuid()::text, 'stub', now(), $1, 1)`, [MIGRATION]);
  };

  const columns = async () =>
    (await db.query(`SELECT "column_name" AS c, "is_nullable" AS n, "column_default" AS d FROM information_schema.columns WHERE "table_name" = 'Order' AND "column_name" IN ('commissionRateBps', 'providerFeeBps', 'buyerShareBps', 'buyerFeeXaf', 'shopFeeXaf') ORDER BY 1`)).rows;

  const amounts = async () =>
    (await db.query(`SELECT "ref", "status"::text AS "status", "totalXaf", "commissionRateBps", "providerFeeBps", "buyerShareBps", "buyerFeeXaf", "shopFeeXaf" FROM "Order" ORDER BY "ref"`)).rows;

  const backfilled = OLD_ORDERS.map((order) => ({
    ref: order.ref,
    status: order.status,
    totalXaf: order.books + order.delivery,
    commissionRateBps: order.kept,
    providerFeeBps: 0,
    buyerShareBps: 0,
    buyerFeeXaf: 0,
    shopFeeXaf: order.shopFee,
  }));

  /** An order as written after the migration: the five columns named. */
  const insertNew = (ref: string, books: number, delivery: number, total: number, fees: [number, number, number, number | null, number]) =>
    db.query(
      `INSERT INTO "Order" ("id", "ref", "buyerId", "storeId", "mode", "status", "booksXaf", "deliveryFeeXaf", "totalXaf", "holdExpiresAt", "idempotencyKey", "commissionRateBps", "providerFeeBps", "buyerShareBps", "buyerFeeXaf", "shopFeeXaf")
       VALUES (gen_random_uuid(), '${ref}', '${USER}', '${STORE}', 'CUSTOMER_PICKUP', 'PENDING_PAYMENT', ${books}, ${delivery}, ${total}, now(), gen_random_uuid(), $1, $2, $3, $4, $5)`,
      fees,
    );

  /** The rollback file through `psql`, as an operator runs it: what it said and how it ended. */
  const psql = (flags: string[]) => {
    const url = new URL(scratch.url);
    // The connection by the environment: no password on a command line, none in a failure's message.
    const env = { ...process.env, PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: scratch.name };
    const run = spawnSync('psql', ['-X', ...flags, '-f', `${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`], { env, encoding: 'utf8' });
    if (run.error) throw run.error;
    return { status: run.status, output: `${run.stdout}${run.stderr}` };
  };

  const snapshot = async () => ({
    columns: await columns(),
    amounts: await amounts(),
    checks: (await db.query(`SELECT "conname" FROM pg_constraint WHERE "conrelid" = '"Order"'::regclass AND "contype" = 'c' ORDER BY 1`)).rows,
    recorded: (await db.query(`SELECT count(*)::int AS n FROM "_prisma_migrations"`)).rows[0].n,
  });

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${USER}', 'Aïcha', 'aicha@example.test', now())`);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`);
    for (const order of OLD_ORDERS) {
      await db.query(
        `INSERT INTO "Order" ("id", "ref", "buyerId", "storeId", "mode", "status", "booksXaf", "deliveryFeeXaf", "totalXaf", "holdExpiresAt", "idempotencyKey", "commissionRateBps")
         VALUES (gen_random_uuid(), '${order.ref}', '${USER}', '${STORE}', 'CUSTOMER_PICKUP', '${order.status}', ${order.books}, ${order.delivery}, ${order.books + order.delivery}, now(), gen_random_uuid(), $1)`,
        [order.rate],
      );
    }
    await db.query(migrationSql(MIGRATION));
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('keeps every old order’s total and shop’s share: the commission on the shop, nothing on the reader', async () => {
    expect(await amounts()).toEqual(backfilled);
    const shares = await db.query(`SELECT "booksXaf" + "deliveryFeeXaf" - "shopFeeXaf" AS s FROM "Order" ORDER BY "ref"`);
    expect(shares.rows.map((row) => row.s)).toEqual(OLD_ORDERS.map((order) => order.share));
  });

  it('leaves the five columns NOT NULL without a default, so a write that forgets one fails', async () => {
    expect(await columns()).toEqual(['buyerFeeXaf', 'buyerShareBps', 'commissionRateBps', 'providerFeeBps', 'shopFeeXaf'].map((c) => ({ c, n: 'NO', d: null })));
    await expect(insertNew('BNH-3112-0100', 1000, 0, 1000, [1000, 0, 10_000, null, 0])).rejects.toThrow(/buyerFeeXaf/);
  });

  it.each([
    ['a total without the reader’s fee', 'Order_amounts', [1000, 0, 10_000, 100, 0], 1000],
    ['a negative reader’s fee', 'Order_amounts', [1000, 0, 10_000, -100, 0], 900],
    ['a shop’s fee above the books', 'Order_amounts', [1000, 0, 0, 0, 1001], 1000],
    ['a provider rate above 15 %', 'Order_providerFeeBps_range', [1000, 1510, 10_000, 100, 0], 1100],
    ['a reader’s share above 100 %', 'Order_buyerShareBps_range', [1000, 0, 10_001, 100, 0], 1100],
  ] as [string, string, [number, number, number, number, number], number][])('refuses %s', async (_, constraint, fees, total) => {
    await expect(insertNew('BNH-3112-0101', 1000, 0, total, fees)).rejects.toThrow(new RegExp(constraint));
  });

  it('rolls back while no reader was charged a fee: the old columns and CHECK are back, and it applies again', async () => {
    await recordApplied();
    await runInOneTransaction(rollbackSql(MIGRATION));
    expect(await columns()).toEqual([{ c: 'commissionRateBps', n: 'YES', d: null }]);
    expect((await db.query(`SELECT count(*)::int AS n FROM "_prisma_migrations"`)).rows[0].n).toBe(0);
    // The old CHECK: the total is books + delivery again.
    await expect(db.query(`UPDATE "Order" SET "totalXaf" = "totalXaf" + 1 WHERE "ref" = 'BNH-3112-0001'`)).rejects.toThrow(/Order_amounts/);
    await db.query(migrationSql(MIGRATION));
    expect(await amounts()).toEqual(backfilled);
  });

  it('refuses to roll back once a reader has a fee, and changes nothing', async () => {
    await recordApplied();
    await insertNew('BNH-3112-0200', 13_000, 1_000, 15_690, [1000, 300, 10_000, 1_690, 0]);
    const kept = await amounts();
    await expect(runInOneTransaction(rollbackSql(MIGRATION))).rejects.toThrow(/service fee/i);
    expect((await columns()).map((row) => row.c)).toHaveLength(5);
    expect(await amounts()).toEqual(kept);
    expect((await db.query(`SELECT count(*)::int AS n FROM "_prisma_migrations"`)).rows[0].n).toBe(1);
  });

  it('refuses to roll back when the old code would pay a shop another share', async () => {
    await db.query(`DELETE FROM "Order" WHERE "ref" = 'BNH-3112-0200'`);
    // A shop that bears the provider's part (a later split, story 08-12): the old code reads the commission only.
    await insertNew('BNH-3112-0201', 13_000, 1_000, 14_000, [1000, 300, 0, 0, 1_690]);
    await expect(runInOneTransaction(rollbackSql(MIGRATION))).rejects.toThrow(/shop/i);
    expect((await columns()).map((row) => row.c)).toHaveLength(5);
  });

  it('the file is safe by itself: a plain « psql -f », without ON_ERROR_STOP nor -1, changes nothing when it refuses', async () => {
    await recordApplied();
    await insertNew('BNH-3112-0202', 13_000, 1_000, 15_690, [1000, 300, 10_000, 1_690, 0]);
    const kept = await snapshot();
    expect(psql([]).output).toMatch(/Rollback refused.*service fee/);
    expect(await snapshot()).toEqual(kept);
    // As the runbook says it: the same refusal, and psql ends in error.
    const runbook = psql(['-v', 'ON_ERROR_STOP=1', '-1']);
    expect(runbook.output).toMatch(/Rollback refused.*service fee/);
    expect(runbook.status).not.toBe(0);
    expect(await snapshot()).toEqual(kept);
  });

  it('and as the runbook runs it, it rolls back once nothing forbids it', async () => {
    await db.query(`DELETE FROM "Order" WHERE "ref" IN ('BNH-3112-0201', 'BNH-3112-0202')`);
    expect(psql(['-v', 'ON_ERROR_STOP=1', '-1']).status).toBe(0);
    expect(await columns()).toEqual([{ c: 'commissionRateBps', n: 'YES', d: null }]);
    expect((await db.query(`SELECT count(*)::int AS n FROM "_prisma_migrations"`)).rows[0].n).toBe(0);
  });
});
