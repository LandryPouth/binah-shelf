import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261214230000_handover_code_recovery (story 09-03): the order gains its renewal and
 * lock counts and the owner's mark (0, 0, false on existing rows), the attempts their generation (1:
 * the only one 09-01 issued). It runs twice without error. Then its rollback in one transaction:
 * the columns go, the orders and attempts stay, and the migration applies again. On a scratch
 * database of its own, built by replaying every migration before it.
 */
const MIGRATION = '20261214230000_handover_code_recovery';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_code_recovery_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000000931';
const STORE = '00000000-0000-4000-8000-000000000932';
const READY = '00000000-0000-4000-8000-000000000933';
const DONE = '00000000-0000-4000-8000-000000000934';
const ORDER = `INSERT INTO "Order" ("id", "ref", "buyerId", "storeId", "mode", "status", "booksXaf", "deliveryFeeXaf", "totalXaf", "holdExpiresAt", "idempotencyKey")`;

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

  const orderColumns = async () =>
    (
      await db.query(
        `SELECT column_name FROM information_schema.columns WHERE table_name = 'Order' AND column_name IN ('handoverCodeRenewals', 'handoverCodeLocks', 'handedOverByAdmin') ORDER BY column_name`,
      )
    ).rows.map((row) => row.column_name);
  const attemptColumns = async () =>
    (await db.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'HandoverCodeAttempt' ORDER BY column_name`)).rows.map((row) => row.column_name);

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${USER}', 'Aïcha', 'aicha@example.test', now())`);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`);
    await db.query(`${ORDER} VALUES ('${READY}', 'BNH-1412-0001', '${USER}', '${STORE}', 'CUSTOMER_PICKUP', 'READY_FOR_HANDOVER', 4000, 0, 4000, now(), gen_random_uuid())`);
    await db.query(`${ORDER} VALUES ('${DONE}', 'BNH-1412-0002', '${USER}', '${STORE}', 'CUSTOMER_PICKUP', 'HANDED_OVER', 3000, 0, 3000, now(), gen_random_uuid())`);
    await db.query(`INSERT INTO "HandoverCodeAttempt" ("id", "orderId", "actorId", "ok") VALUES (gen_random_uuid(), '${READY}', '${USER}', false)`);
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('adds the counts, the owner’s mark and the attempts’ generation; runs twice; rollback removes them and keeps the rows; applies again', async () => {
    await db.query(migrationSql(MIGRATION));
    // Idempotent, as 09-01's: a second run changes nothing and fails on nothing.
    await db.query(migrationSql(MIGRATION));

    expect(await orderColumns()).toEqual(['handedOverByAdmin', 'handoverCodeLocks', 'handoverCodeRenewals']);
    expect((await db.query(`SELECT "ref", "handoverCodeRenewals" AS r, "handoverCodeLocks" AS l, "handedOverByAdmin" AS a FROM "Order" ORDER BY "ref"`)).rows).toEqual([
      { ref: 'BNH-1412-0001', r: 0, l: 0, a: false },
      { ref: 'BNH-1412-0002', r: 0, l: 0, a: false },
    ]);
    expect((await db.query(`SELECT "generation" FROM "HandoverCodeAttempt"`)).rows).toEqual([{ generation: 1 }]);
    await expect(db.query(`UPDATE "Order" SET "handoverCodeRenewals" = 4 WHERE "id" = '${READY}'`)).rejects.toThrow(/Order_handoverCodeRenewals_range/);
    await expect(db.query(`UPDATE "Order" SET "handoverCodeLocks" = -1 WHERE "id" = '${READY}'`)).rejects.toThrow(/Order_handoverCodeLocks_non_negative/);
    expect((await db.query(`SELECT indexname FROM pg_indexes WHERE tablename = 'HandoverCodeAttempt' AND indexname LIKE '%orderId%' ORDER BY indexname`)).rows).toEqual([
      { indexname: 'HandoverCodeAttempt_orderId_generation_createdAt_idx' },
    ]);

    // As the API writes it: a renewal and a lock, and an owner's confirmation.
    await db.query(`UPDATE "Order" SET "handoverCodeGeneration" = 2, "handoverCodeRenewals" = 1, "handoverCodeLocks" = 1 WHERE "id" = '${READY}'`);
    await db.query(`UPDATE "Order" SET "handedOverByAdmin" = true, "handedOverBy" = '${USER}', "handedOverAt" = now() WHERE "id" = '${DONE}'`);
    await db.query(`INSERT INTO "HandoverCodeAttempt" ("id", "orderId", "actorId", "ok", "generation") VALUES (gen_random_uuid(), '${READY}', '${USER}', false, 2)`);

    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES
        (gen_random_uuid()::text, 'stub', now(), $1, 1), (gen_random_uuid()::text, 'stub', now(), $2, 1)`,
      [MIGRATION, before[before.length - 1]],
    );
    const rollback = readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8');
    await db.query('BEGIN');
    await db.query(rollback);
    await db.query('COMMIT');

    expect((await db.query(`SELECT "migration_name" FROM "_prisma_migrations"`)).rows).toEqual([{ migration_name: before[before.length - 1] }]);
    expect(await orderColumns()).toEqual([]);
    expect(await attemptColumns()).toEqual(['actorId', 'createdAt', 'id', 'ok', 'orderId']);
    // The rows stay: the renewed order keeps its generation (09-01 reads any), the owner's handover stays handed over.
    expect((await db.query(`SELECT "ref", "status"::text AS s, "handoverCodeGeneration" AS g, "handedOverBy" AS by FROM "Order" ORDER BY "ref"`)).rows).toEqual([
      { ref: 'BNH-1412-0001', s: 'READY_FOR_HANDOVER', g: 2, by: null },
      { ref: 'BNH-1412-0002', s: 'HANDED_OVER', g: 1, by: USER },
    ]);
    expect((await db.query(`SELECT count(*)::int AS n FROM "HandoverCodeAttempt"`)).rows).toEqual([{ n: 2 }]);
    expect((await db.query(`SELECT indexname FROM pg_indexes WHERE tablename = 'HandoverCodeAttempt' AND indexname LIKE '%orderId%'`)).rows).toEqual([
      { indexname: 'HandoverCodeAttempt_orderId_createdAt_idx' },
    ]);

    // And the migration applies again.
    await db.query(migrationSql(MIGRATION));
    expect(await orderColumns()).toEqual(['handedOverByAdmin', 'handoverCodeLocks', 'handoverCodeRenewals']);
    expect((await db.query(`SELECT "generation" FROM "HandoverCodeAttempt" ORDER BY "generation"`)).rows).toEqual([{ generation: 1 }, { generation: 1 }]);
  });
});
