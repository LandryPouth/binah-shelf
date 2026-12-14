import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261214190000_order_handover (story 09-01): OrderStatus gains HANDED_OVER, the order
 * its handover columns (generation 1 on existing rows) and the attempts table. Then its rollback,
 * in one transaction: a handed-over order goes back to READY_FOR_HANDOVER, its HANDED_OVER history
 * row goes, the rest is intact, the enum loses the value, the pending index still works, and the
 * migration applies again. On a scratch database of its own, built by replaying every migration before it.
 */
const MIGRATION = '20261214190000_order_handover';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_handover_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000000901';
const STORE = '00000000-0000-4000-8000-000000000902';
const READY = '00000000-0000-4000-8000-000000000903';
const PENDING = '00000000-0000-4000-8000-000000000904';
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

  const statuses = async () => (await db.query(`SELECT unnest(enum_range(NULL::"OrderStatus"))::text AS s`)).rows.map((row) => row.s);
  const orders = async () => (await db.query(`SELECT "ref", "status"::text AS status, "totalXaf" FROM "Order" ORDER BY "ref"`)).rows;
  const history = async () => (await db.query(`SELECT "orderId", "from"::text AS "from", "to"::text AS "to" FROM "OrderStatusHistory" ORDER BY "at", "to"`)).rows;
  const columns = async () =>
    (await db.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'Order' AND column_name LIKE 'hand%' ORDER BY column_name`)).rows.map((row) => row.column_name);

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${USER}', 'Aïcha', 'aicha@example.test', now())`);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`);
    await db.query(`${ORDER} VALUES ('${READY}', 'BNH-1412-0001', '${USER}', '${STORE}', 'CUSTOMER_PICKUP', 'READY_FOR_HANDOVER', 4000, 0, 4000, now(), gen_random_uuid())`);
    await db.query(`${ORDER} VALUES ('${PENDING}', 'BNH-1412-0002', '${USER}', '${STORE}', 'CUSTOMER_PICKUP', 'PENDING_PAYMENT', 3000, 0, 3000, now() - interval '1 hour', gen_random_uuid())`);
    await db.query(`INSERT INTO "OrderStatusHistory" ("id", "orderId", "from", "to", "at") VALUES (gen_random_uuid(), '${READY}', 'ACCEPTED', 'READY_FOR_HANDOVER', now() - interval '1 hour')`);
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('adds HANDED_OVER and the handover columns; rollback brings a handed-over order back to ready, and applies again', async () => {
    await db.query(migrationSql(MIGRATION));

    expect(await statuses()).toEqual(['PENDING_PAYMENT', 'PAYMENT_EXPIRED', 'CANCELLED', 'PAID', 'ACCEPTED', 'READY_FOR_HANDOVER', 'HANDED_OVER']);
    expect(await columns()).toEqual(['handedOverAt', 'handedOverBy', 'handoverCodeGeneration']);
    expect((await db.query(`SELECT "handoverCodeGeneration" AS g, "handedOverAt" AS at FROM "Order" ORDER BY "ref"`)).rows).toEqual([
      { g: 1, at: null },
      { g: 1, at: null },
    ]);
    await expect(db.query(`UPDATE "Order" SET "handoverCodeGeneration" = 0 WHERE "id" = '${READY}'`)).rejects.toThrow(/Order_handoverCodeGeneration_positive/);

    // The handover, as the API writes it: status, time, author, history and attempts (never the code).
    await db.query(`UPDATE "Order" SET "status" = 'HANDED_OVER', "handedOverAt" = now(), "handedOverBy" = '${USER}' WHERE "id" = '${READY}'`);
    await db.query(`INSERT INTO "OrderStatusHistory" ("id", "orderId", "from", "to", "at", "actorId") VALUES (gen_random_uuid(), '${READY}', 'READY_FOR_HANDOVER', 'HANDED_OVER', now(), '${USER}')`);
    await db.query(`INSERT INTO "HandoverCodeAttempt" ("id", "orderId", "actorId", "ok") VALUES (gen_random_uuid(), '${READY}', '${USER}', false), (gen_random_uuid(), '${READY}', '${USER}', true)`);
    expect((await db.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'HandoverCodeAttempt' ORDER BY column_name`)).rows.map((row) => row.column_name)).toEqual([
      'actorId',
      'createdAt',
      'id',
      'ok',
      'orderId',
    ]);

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
    expect(await statuses()).toEqual(['PENDING_PAYMENT', 'PAYMENT_EXPIRED', 'CANCELLED', 'PAID', 'ACCEPTED', 'READY_FOR_HANDOVER']);
    expect(await columns()).toEqual([]);
    expect((await db.query(`SELECT to_regclass('"HandoverCodeAttempt"') AS t`)).rows).toEqual([{ t: null }]);
    expect(await orders()).toEqual([
      { ref: 'BNH-1412-0001', status: 'READY_FOR_HANDOVER', totalXaf: 4000 },
      { ref: 'BNH-1412-0002', status: 'PENDING_PAYMENT', totalXaf: 3000 },
    ]);
    expect(await history()).toEqual([{ orderId: READY, from: 'ACCEPTED', to: 'READY_FOR_HANDOVER' }]);
    // The default and the expiry sweep's partial index are back.
    expect((await db.query(`SELECT indexdef FROM pg_indexes WHERE indexname = 'Order_pending_holdExpiresAt_idx'`)).rows[0].indexdef).toMatch(/WHERE \(status = 'PENDING_PAYMENT'/);
    expect((await db.query(`SELECT column_default FROM information_schema.columns WHERE table_name = 'Order' AND column_name = 'status'`)).rows[0].column_default).toMatch(/PENDING_PAYMENT/);

    // And the migration applies again.
    await db.query(migrationSql(MIGRATION));
    expect(await statuses()).toContain('HANDED_OVER');
    expect(await columns()).toEqual(['handedOverAt', 'handedOverBy', 'handoverCodeGeneration']);
  });
});
