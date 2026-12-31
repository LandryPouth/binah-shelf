import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261230000000_orange_dial_code (story 08-02): two nullable columns on
 * `ProviderOperation`; its rollback drops them and keeps the operation, followed by its IDOPER, and
 * the migration applies again. On a scratch database of its own
 * (`<test db>_orange_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20261230000000_orange_dial_code';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_orange_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000000821';
const STORE = '00000000-0000-4000-8000-000000000822';
const ORDER = '00000000-0000-4000-8000-000000000823';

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

  const columns = async () =>
    (await db.query(`SELECT "column_name" AS c FROM information_schema.columns WHERE "table_name" = 'ProviderOperation' AND "column_name" IN ('dialCode', 'dialUntil') AND "is_nullable" = 'YES' ORDER BY 1`)).rows.map((row) => row.c);

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${USER}', 'Aïcha', 'aicha@example.test', now())`);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`);
    await db.query(
      `INSERT INTO "Order" ("id", "ref", "buyerId", "storeId", "mode", "status", "booksXaf", "deliveryFeeXaf", "totalXaf", "holdExpiresAt", "idempotencyKey") VALUES ('${ORDER}', 'BNH-3012-0001', '${USER}', '${STORE}', 'CUSTOMER_PICKUP', 'PENDING_PAYMENT', 14000, 0, 14000, now(), gen_random_uuid())`,
    );
    const { rows } = await db.query(`INSERT INTO "PaymentIntent" ("id", "orderId", "purpose", "amountXaf", "operator", "msisdn", "updatedAt") VALUES (gen_random_uuid(), '${ORDER}', 'COLLECTION', 14000, 'ORANGE', '690000000', now()) RETURNING "id"`);
    await db.query(`INSERT INTO "ProviderOperation" ("id", "intentId", "kind", "state", "idoper") VALUES (gen_random_uuid(), $1, 'COLLECT', 'ACCEPTED', 'OP1')`, [rows[0].id]);
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('adds the two columns; the rollback drops them and keeps the operation; the migration applies again', async () => {
    await db.query(migrationSql(MIGRATION));
    expect(await columns()).toEqual(['dialCode', 'dialUntil']);
    // No CHECK: a refused write would lose the IDOPER.
    await db.query(`UPDATE "ProviderOperation" SET "dialCode" = 'anything', "dialUntil" = now()`);

    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES (gen_random_uuid()::text, 'stub', now(), $1, 1)`, [MIGRATION]);
    await db.query('BEGIN');
    await db.query(rollbackSql(MIGRATION));
    await db.query('COMMIT');
    expect(await columns()).toEqual([]);
    expect((await db.query(`SELECT count(*)::int AS n FROM "_prisma_migrations"`)).rows[0].n).toBe(0);
    expect((await db.query(`SELECT "idoper" AS i FROM "ProviderOperation"`)).rows).toEqual([{ i: 'OP1' }]);
    await db.query(migrationSql(MIGRATION));
    expect(await columns()).toEqual(['dialCode', 'dialUntil']);
  });
});
