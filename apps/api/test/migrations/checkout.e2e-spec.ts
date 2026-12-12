import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261211150000_checkout (story 07-04): the order's handover snapshot and the saved
 * delivery addresses, held by their CHECKs; an order of story 07-01 (no snapshot) stays valid. Then
 * its rollback: refused while an order holds a snapshot unless the operator confirms the loss,
 * after which the orders are as before and the migration applies again. On a scratch database of
 * its own (`<test db>_checkout_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20261211150000_checkout';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_checkout_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000000201';
const STORE = '00000000-0000-4000-8000-000000000202';
const OLD_ORDER = '00000000-0000-4000-8000-000000000203';
const ORDER = `INSERT INTO "Order" ("id", "ref", "buyerId", "storeId", "mode", "booksXaf", "totalXaf", "holdExpiresAt", "idempotencyKey"`;
const ADDRESS = `INSERT INTO "DeliveryAddress" ("id", "userId", "label", "recipientName", "phone", "city", "district", "addressLine", "landmark")`;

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
    // An order of story 07-01, placed before the checkout existed.
    await db.query(`${ORDER}) VALUES ('${OLD_ORDER}', 'BNH-1012-0001', '${USER}', '${STORE}', 'CUSTOMER_PICKUP', 5000, 5000, now(), gen_random_uuid())`);
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('the snapshot and the addresses are held by their CHECKs; the rollback asks before dropping a snapshot, then reverses all', async () => {
    await db.query(migrationSql(MIGRATION));
    // The order of 07-01 is valid as it is, and moves on (its status changes) with no snapshot.
    await db.query(`UPDATE "Order" SET "status" = 'PAYMENT_EXPIRED' WHERE "id" = '${OLD_ORDER}'`);
    expect((await db.query(`SELECT "recipientPhoneVerified" FROM "Order"`)).rows).toEqual([{ recipientPhoneVerified: false }]);

    const order = (n: number, extra: string, values: string) =>
      db.query(`${ORDER}, "termsAcceptedAt", ${extra}) VALUES (gen_random_uuid(), 'BNH-1112-000${n}', '${USER}', '${STORE}', ${values})`);
    const pickupCols = `"recipientName", "recipientPhone", "pickupAddress", "pickupSlot"`;
    const deliveryCols = `"recipientName", "recipientPhone", "zoneLabel", "carrier", "carrierName", "district", "addressLine"`;
    const head = (mode: string, fee: number) => `'${mode}', 5000, ${5000 + fee}, now(), gen_random_uuid(), now()`;
    await order(2, pickupCols, `${head('CUSTOMER_PICKUP', 0)}, 'Aïcha', '+237690123456', 'Rue 1, Bastos', 'Samedi 12 déc. · 9 h – 12 h'`);
    await order(3, deliveryCols, `${head('SELLER_DELIVERY', 0)}, 'Aïcha', '+237690123456', 'Bastos', 'SELLER', 'Serge', 'Bastos', 'Rue 1'`);
    await expect(order(4, `"recipientName", "recipientPhone"`, `${head('CUSTOMER_PICKUP', 0)}, 'Aïcha', '+237690123456'`)).rejects.toThrow(/Order_handover_snapshot/);
    await expect(order(4, `"recipientName", "recipientPhone", "zoneLabel", "carrier"`, `${head('SELLER_DELIVERY', 0)}, 'Aïcha', '+237690123456', 'Bastos', 'SELLER'`)).rejects.toThrow(/Order_handover_snapshot/);
    await expect(order(4, `"pickupAddress", "pickupSlot"`, `${head('CUSTOMER_PICKUP', 0)}, 'Rue 1', 'Samedi'`)).rejects.toThrow(/Order_handover_snapshot/);
    await expect(order(4, pickupCols, `${head('CUSTOMER_PICKUP', 0)}, 'Aïcha', '690123456', 'Rue 1', 'Samedi'`)).rejects.toThrow(/Order_recipientPhone_e164/);

    const address = (values: string) => db.query(`${ADDRESS} VALUES (gen_random_uuid(), '${USER}', ${values})`);
    await address(`'Maison', 'Aïcha', '+237690123456', 'YAOUNDE', 'Bastos', 'Rue 1', NULL`);
    await expect(address(`'', 'Aïcha', '+237690123456', 'YAOUNDE', 'Bastos', 'Rue 1', NULL`)).rejects.toThrow(/DeliveryAddress_lengths/);
    await expect(address(`'Maison', 'Aïcha', '+237690123456', 'YAOUNDE', 'Bastos', repeat('x', 121), NULL`)).rejects.toThrow(/DeliveryAddress_lengths/);
    await expect(address(`'Maison', 'Aïcha', '+237690123456', 'YAOUNDE', 'Bastos', 'Rue 1', repeat('x', 161)`)).rejects.toThrow(/DeliveryAddress_lengths/);
    await expect(address(`'Maison', 'Aïcha', '+33612345678', 'YAOUNDE', 'Bastos', 'Rue 1', NULL`)).rejects.toThrow(/DeliveryAddress_phone_e164/);
    // An address goes with its account (the account itself is anonymised by identity, never removed).
    expect((await db.query(`SELECT count(*)::int AS n FROM "DeliveryAddress"`)).rows[0].n).toBe(1);

    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES
        (gen_random_uuid()::text, 'stub', now(), $1, 1), (gen_random_uuid()::text, 'stub', now(), $2, 1)`,
      [MIGRATION, before[before.length - 1]],
    );
    const rollback = readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8');
    // Two orders hold a snapshot: refused without the operator's word, nothing changed.
    await db.query('BEGIN');
    await expect(db.query(rollback)).rejects.toThrow(/confirm_checkout_loss/);
    await db.query('ROLLBACK');
    expect((await db.query(`SELECT to_regclass('"DeliveryAddress"') AS a`)).rows).toEqual([{ a: '"DeliveryAddress"' }]);

    await db.query('BEGIN');
    await db.query(`SET LOCAL binah.confirm_checkout_loss = 'yes'`);
    await db.query(rollback);
    await db.query('COMMIT');
    expect((await db.query(`SELECT "migration_name" FROM "_prisma_migrations"`)).rows).toEqual([{ migration_name: before[before.length - 1] }]);
    expect((await db.query(`SELECT to_regclass('"DeliveryAddress"') AS a`)).rows).toEqual([{ a: null }]);
    expect((await db.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'Order' AND column_name IN ('recipientName', 'termsAcceptedAt', 'pickupSlot', 'recipientPhoneVerified')`)).rows[0].n).toBe(0);
    expect((await db.query(`SELECT "ref", "mode", "totalXaf" FROM "Order" ORDER BY "ref"`)).rows).toEqual([
      { ref: 'BNH-1012-0001', mode: 'CUSTOMER_PICKUP', totalXaf: 5000 },
      { ref: 'BNH-1112-0002', mode: 'CUSTOMER_PICKUP', totalXaf: 5000 },
      { ref: 'BNH-1112-0003', mode: 'SELLER_DELIVERY', totalXaf: 5000 },
    ]);
    // And the migration applies again.
    await db.query(migrationSql(MIGRATION));
  });
});
