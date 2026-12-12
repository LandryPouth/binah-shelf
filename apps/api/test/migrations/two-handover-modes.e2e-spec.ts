import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261212230000_two_handover_modes (story 07-08): a partner zone keeps its districts,
 * delay and fee without carrier columns; a partner order becomes SELLER_DELIVERY with its fee and
 * snapshot unchanged; HandoverMode has two values. Then its rollback, in one transaction: the
 * columns and the enum value come back (zones as SELLER « — »), order data intact, and the
 * migration applies again. On a scratch database of its own, built by replaying every migration before it.
 */
const MIGRATION = '20261212230000_two_handover_modes';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_two_modes_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000000301';
const STORE = '00000000-0000-4000-8000-000000000302';
const ZONE_ID = '00000000-0000-4000-8000-000000000303';
const PARTNER_ORDER = '00000000-0000-4000-8000-000000000304';
const PICKUP_ORDER = '00000000-0000-4000-8000-000000000305';
const ORDER = `INSERT INTO "Order" ("id", "ref", "buyerId", "storeId", "mode", "booksXaf", "deliveryFeeXaf", "totalXaf", "holdExpiresAt", "idempotencyKey", "termsAcceptedAt", "recipientName", "recipientPhone"`;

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

  const orders = async () =>
    (await db.query(`SELECT "ref", "mode"::text AS mode, "deliveryFeeXaf", "totalXaf", "zoneLabel", "delayLabel", "district", "addressLine", "pickupAddress" FROM "Order" ORDER BY "ref"`)).rows;
  const columns = async (table: string) =>
    (await db.query(`SELECT column_name FROM information_schema.columns WHERE table_name = $1 AND column_name IN ('carrier', 'carrierName') ORDER BY column_name`, [table])).rows.map((row) => row.column_name);
  const modes = async () =>
    (await db.query(`SELECT unnest(enum_range(NULL::"HandoverMode"))::text AS mode`)).rows.map((row) => row.mode);

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${USER}', 'Aïcha', 'aicha@example.test', now())`);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`);
    await db.query(
      `INSERT INTO "DeliveryZone" ("id", "storeId", "position", "districts", "restOfCity", "city", "carrier", "carrierName", "delay", "feeXaf")
       VALUES ('${ZONE_ID}', '${STORE}', 0, ARRAY['Bastos', 'Nlongkak'], false, 'YAOUNDE', 'PARTNER', 'Yango Delivery', 'NEXT_DAY', 2000)`,
    );
    await db.query(
      `${ORDER}, "zoneLabel", "carrier", "carrierName", "delayLabel", "district", "addressLine") VALUES
       ('${PARTNER_ORDER}', 'BNH-1212-0001', '${USER}', '${STORE}', 'SELLER_PARTNER_DELIVERY', 5000, 2000, 7000, now(), gen_random_uuid(), now(), 'Aïcha', '+237690123456', 'Bastos, Nlongkak', 'PARTNER', 'Yango Delivery', 'Demain', 'Nlongkak', 'Rue 1')`,
    );
    await db.query(
      `${ORDER}, "pickupAddress", "pickupSlot") VALUES
       ('${PICKUP_ORDER}', 'BNH-1212-0002', '${USER}', '${STORE}', 'CUSTOMER_PICKUP', 4000, 0, 4000, now(), gen_random_uuid(), now(), 'Aïcha', '+237690123456', 'Rue 2, Bastos', 'Samedi 12 déc. · 9 h – 12 h')`,
    );
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('partner zone and order rewritten, two modes left; rollback restores columns, order amounts intact', async () => {
    const ordersBefore = await orders();
    await db.query(migrationSql(MIGRATION));

    expect(await modes()).toEqual(['CUSTOMER_PICKUP', 'SELLER_DELIVERY']);
    expect(await columns('DeliveryZone')).toEqual([]);
    expect(await columns('Order')).toEqual([]);
    expect((await db.query(`SELECT to_regtype('"DeliveryCarrier"') AS t`)).rows).toEqual([{ t: null }]);
    expect((await db.query(`SELECT "districts", "delay"::text AS delay, "feeXaf" FROM "DeliveryZone"`)).rows).toEqual([
      { districts: ['Bastos', 'Nlongkak'], delay: 'NEXT_DAY', feeXaf: 2000 },
    ]);
    const after = await orders();
    expect(after).toEqual(ordersBefore.map((row) => (row.mode === 'SELLER_PARTNER_DELIVERY' ? { ...row, mode: 'SELLER_DELIVERY' } : row)));
    expect(after[0]).toMatchObject({ mode: 'SELLER_DELIVERY', deliveryFeeXaf: 2000, totalXaf: 7000, zoneLabel: 'Bastos, Nlongkak', delayLabel: 'Demain', addressLine: 'Rue 1' });
    // The snapshot CHECK still holds a delivery to its zone, district and address, without a carrier.
    await expect(
      db.query(`${ORDER}, "zoneLabel") VALUES (gen_random_uuid(), 'BNH-1212-0003', '${USER}', '${STORE}', 'SELLER_DELIVERY', 5000, 0, 5000, now(), gen_random_uuid(), now(), 'Aïcha', '+237690123456', 'Bastos')`),
    ).rejects.toThrow(/Order_handover_snapshot/);
    await expect(
      db.query(`${ORDER}, "zoneLabel", "district", "addressLine") VALUES (gen_random_uuid(), 'BNH-1212-0003', '${USER}', '${STORE}', 'SELLER_PARTNER_DELIVERY', 5000, 0, 5000, now(), gen_random_uuid(), now(), 'Aïcha', '+237690123456', 'Bastos', 'Bastos', 'Rue 1')`),
    ).rejects.toThrow(/invalid input value for enum/);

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
    expect(await modes()).toEqual(['CUSTOMER_PICKUP', 'SELLER_DELIVERY', 'SELLER_PARTNER_DELIVERY']);
    expect(await columns('DeliveryZone')).toEqual(['carrier', 'carrierName']);
    expect(await columns('Order')).toEqual(['carrier', 'carrierName']);
    expect((await db.query(`SELECT "carrier"::text AS carrier, "carrierName", "feeXaf" FROM "DeliveryZone"`)).rows).toEqual([
      { carrier: 'SELLER', carrierName: '—', feeXaf: 2000 },
    ]);
    expect(await orders()).toEqual(after);
    expect((await db.query(`SELECT "ref", "carrier"::text AS carrier FROM "Order" ORDER BY "ref"`)).rows).toEqual([
      { ref: 'BNH-1212-0001', carrier: 'SELLER' },
      { ref: 'BNH-1212-0002', carrier: null },
    ]);
    // The old CHECK is back: a delivery needs its carrier again.
    await expect(
      db.query(`${ORDER}, "zoneLabel", "district", "addressLine") VALUES (gen_random_uuid(), 'BNH-1212-0003', '${USER}', '${STORE}', 'SELLER_DELIVERY', 5000, 0, 5000, now(), gen_random_uuid(), now(), 'Aïcha', '+237690123456', 'Bastos', 'Bastos', 'Rue 1')`),
    ).rejects.toThrow(/Order_handover_snapshot/);

    // And the migration applies again.
    await db.query(migrationSql(MIGRATION));
    expect(await modes()).toEqual(['CUSTOMER_PICKUP', 'SELLER_DELIVERY']);
    expect(await orders()).toEqual(after);
  });
});
