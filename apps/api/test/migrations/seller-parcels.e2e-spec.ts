import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261212160000_seller_parcels (story 07-06): the payment's facts on the order, the
 * commission rate held to 0–10 000 by its CHECK; orders before it stay valid with none. Then its
 * rollback: refused while an order is paid unless the operator confirms the loss, after which the
 * orders keep their status and the migration applies again. On a scratch database of its own
 * (`<test db>_seller_parcels_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20261212160000_seller_parcels';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_seller_parcels_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000000301';
const STORE = '00000000-0000-4000-8000-000000000302';
const OLD_ORDER = '00000000-0000-4000-8000-000000000303';
const ORDER = `INSERT INTO "Order" ("id", "ref", "buyerId", "storeId", "mode", "booksXaf", "totalXaf", "holdExpiresAt", "idempotencyKey"`;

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

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${USER}', 'Aïcha', 'aicha@example.test', now())`);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`);
    // An order placed before the migration, awaiting payment.
    await db.query(`${ORDER}) VALUES ('${OLD_ORDER}', 'BNH-1112-0001', '${USER}', '${STORE}', 'CUSTOMER_PICKUP', 5000, 5000, now(), gen_random_uuid())`);
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('the facts are added empty, the rate held to 0–10 000; the rollback asks before dropping a payment, then reverses all', async () => {
    await db.query(migrationSql(MIGRATION));
    expect((await db.query(`SELECT "paidAt", "acceptBy", "acceptedAt", "commissionRateBps" FROM "Order"`)).rows).toEqual([
      { paidAt: null, acceptBy: null, acceptedAt: null, commissionRateBps: null },
    ]);
    const pay = (rate: number) =>
      db.query(`UPDATE "Order" SET "status" = 'PAID', "paidAt" = now(), "acceptBy" = now() + interval '2 hours', "commissionRateBps" = ${rate} WHERE "id" = '${OLD_ORDER}'`);
    await expect(pay(-1)).rejects.toThrow(/Order_commissionRateBps_range/);
    await expect(pay(10_001)).rejects.toThrow(/Order_commissionRateBps_range/);
    await pay(10_000);
    await pay(1000);

    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES
        (gen_random_uuid()::text, 'stub', now(), $1, 1), (gen_random_uuid()::text, 'stub', now(), $2, 1)`,
      [MIGRATION, before[before.length - 1]],
    );
    const rollback = readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8');
    // A paid order: refused without the operator's word, nothing changed.
    await db.query('BEGIN');
    await expect(db.query(rollback)).rejects.toThrow(/confirm_payment_facts_loss/);
    await db.query('ROLLBACK');
    expect((await db.query(`SELECT "commissionRateBps" FROM "Order"`)).rows).toEqual([{ commissionRateBps: 1000 }]);

    await db.query('BEGIN');
    await db.query(`SET LOCAL binah.confirm_payment_facts_loss = 'yes'`);
    await db.query(rollback);
    await db.query('COMMIT');
    expect((await db.query(`SELECT "migration_name" FROM "_prisma_migrations"`)).rows).toEqual([{ migration_name: before[before.length - 1] }]);
    expect((await db.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'Order' AND column_name IN ('paidAt', 'acceptBy', 'acceptedAt', 'commissionRateBps')`)).rows[0].n).toBe(0);
    // The order keeps its status.
    expect((await db.query(`SELECT "ref", "status"::text AS "status" FROM "Order"`)).rows).toEqual([{ ref: 'BNH-1112-0001', status: 'PAID' }]);
    // And the migration applies again.
    await db.query(migrationSql(MIGRATION));
  });
});
