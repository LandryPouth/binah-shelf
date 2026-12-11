import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261210231000_delivery_settings (story 07-03): delivery zones, pickup hours, the
 * pickup note and a pause of orders, held by their CHECKs; then its rollback, which leaves the
 * shops as they were, and the migration applies again. On a scratch database of its own
 * (`<test db>_delivery_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20261210231000_delivery_settings';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_delivery_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const STORE = '00000000-0000-4000-8000-000000000103';
const ZONE = `INSERT INTO "DeliveryZone" ("id", "storeId", "position", "districts", "restOfCity", "city", "carrier", "carrierName", "delay", "feeXaf")`;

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
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`);
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('zones, hours, note and pause are held by their CHECKs; the rollback reverses them and leaves the shop', async () => {
    await db.query(migrationSql(MIGRATION));
    expect((await db.query(`SELECT "pickupNote", "ordersPausedFrom" FROM "Store"`)).rows).toEqual([{ pickupNote: null, ordersPausedFrom: null }]);

    const zone = (values: string) => db.query(`${ZONE} VALUES (gen_random_uuid(), '${STORE}', ${values})`);
    await zone(`0, ARRAY['Bastos'], false, 'YAOUNDE', 'SELLER', 'Serge', 'NEXT_DAY', 1000`);
    await zone(`1, ARRAY[]::text[], true, 'YAOUNDE', 'PARTNER', 'Yango Delivery', 'WITHIN_48H', 50000`);
    await expect(zone(`2, ARRAY[]::text[], false, 'YAOUNDE', 'SELLER', 'Serge', 'NEXT_DAY', 0`)).rejects.toThrow(/DeliveryZone_districts_or_rest/);
    await expect(zone(`2, ARRAY['Essos'], true, 'YAOUNDE', 'SELLER', 'Serge', 'NEXT_DAY', 0`)).rejects.toThrow(/DeliveryZone_districts_or_rest/);
    await expect(zone(`2, ARRAY['Essos'], false, 'YAOUNDE', 'SELLER', 'Serge', 'NEXT_DAY', 50001`)).rejects.toThrow(/DeliveryZone_fee_range/);
    await expect(zone(`2, ARRAY['Essos'], false, 'YAOUNDE', 'SELLER', '', 'NEXT_DAY', 0`)).rejects.toThrow(/DeliveryZone_carrierName_length/);
    await expect(zone(`12, ARRAY['Essos'], false, 'YAOUNDE', 'SELLER', 'Serge', 'NEXT_DAY', 0`)).rejects.toThrow(/DeliveryZone_position_range/);
    await expect(zone(`1, ARRAY['Essos'], false, 'YAOUNDE', 'SELLER', 'Serge', 'NEXT_DAY', 0`)).rejects.toThrow(/DeliveryZone_storeId_position_key/);

    const hours = (values: string) => db.query(`INSERT INTO "PickupHours" ("storeId", "weekday", "opensAt", "closesAt") VALUES ('${STORE}', ${values})`);
    await hours('1, 540, 1140');
    await hours('7, 0, 1440');
    await expect(hours('2, 600, 600')).rejects.toThrow(/PickupHours_range/);
    await expect(hours('2, 1200, 1500')).rejects.toThrow(/PickupHours_range/);
    await expect(hours('8, 540, 600')).rejects.toThrow(/PickupHours_range/);

    await expect(db.query(`UPDATE "Store" SET "pickupNote" = repeat('x', 121)`)).rejects.toThrow(/Store_pickupNote_length/);
    await expect(db.query(`UPDATE "Store" SET "ordersPausedFrom" = '2026-12-26', "ordersPausedUntil" = '2026-12-24'`)).rejects.toThrow(/Store_ordersPaused_range/);
    await expect(db.query(`UPDATE "Store" SET "ordersPausedFrom" = '2026-12-24'`)).rejects.toThrow(/Store_ordersPaused_range/);
    await expect(db.query(`UPDATE "Store" SET "ordersPausedNote" = 'Inventaire'`)).rejects.toThrow(/Store_ordersPaused_range/);
    await db.query(`UPDATE "Store" SET "pickupNote" = 'à l’étage', "ordersPausedFrom" = '2026-12-24', "ordersPausedUntil" = '2026-12-26', "ordersPausedNote" = 'Inventaire'`);
    // The two zones that held.
    expect((await db.query(`SELECT count(*)::int AS n FROM "DeliveryZone"`)).rows[0].n).toBe(2);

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
    expect((await db.query(`SELECT to_regclass('"DeliveryZone"') AS z, to_regclass('"PickupHours"') AS h`)).rows).toEqual([{ z: null, h: null }]);
    expect((await db.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'Store' AND column_name IN ('pickupNote', 'ordersPausedFrom', 'ordersPausedUntil', 'ordersPausedNote')`)).rows[0].n).toBe(0);
    expect((await db.query(`SELECT count(*)::int AS n FROM pg_type WHERE typname IN ('DeliveryCarrier', 'DeliveryDelay')`)).rows[0].n).toBe(0);
    expect((await db.query(`SELECT "slug", "name" FROM "Store"`)).rows).toEqual([{ slug: 'page-237', name: 'Page 237' }]);

    // And the migration applies again.
    await db.query(migrationSql(MIGRATION));
    await db.query(`DELETE FROM "Store"`);
  });
});
