import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261207120000_low_stock_threshold (story 05-04): « Alerte stock bas à » on Listing,
 * 1 for every existing copy, held within 0–99 by its CHECK; then its rollback, which leaves the
 * stock as it was, and the migration applies again. On a scratch database of its own
 * (`<test db>_threshold_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20261207120000_low_stock_threshold';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_threshold_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const STORE = '00000000-0000-4000-8000-000000000102';
const BOOK = '00000000-0000-4000-8000-000000000202';
const EDITION = '00000000-0000-4000-8000-000000000302';
const LISTING = '00000000-0000-4000-8000-000000000402';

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
    await db.query(`INSERT INTO "Book" ("id", "slug", "title", "author", "updatedAt") VALUES ('${BOOK}', 'petit-pays', 'Petit Pays', 'Gaël Faye', now())`);
    await db.query(`INSERT INTO "BookEdition" ("id", "bookId", "updatedAt") VALUES ('${EDITION}', '${BOOK}', now())`);
    await db.query(
      `INSERT INTO "Listing" ("id", "bookId", "editionId", "storeId", "priceXaf", "condition", "quantity", "reservedQuantity", "status", "publishedAt", "updatedAt")
       VALUES ('${LISTING}', '${BOOK}', '${EDITION}', '${STORE}', 5500, 'NEW', 2, 1, 'PUBLISHED', now(), now())`,
    );
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('existing copies take 1, the threshold stays within 0–99; the rollback reverses it and leaves the stock', async () => {
    await db.query(migrationSql(MIGRATION));
    expect((await db.query(`SELECT "quantity", "reservedQuantity", "lowStockThreshold" FROM "Listing"`)).rows).toEqual([{ quantity: 2, reservedQuantity: 1, lowStockThreshold: 1 }]);
    await expect(db.query(`UPDATE "Listing" SET "lowStockThreshold" = -1`)).rejects.toThrow(/Listing_lowStockThreshold_range/);
    await expect(db.query(`UPDATE "Listing" SET "lowStockThreshold" = 100`)).rejects.toThrow(/Listing_lowStockThreshold_range/);
    await db.query(`UPDATE "Listing" SET "lowStockThreshold" = 0`);
    await db.query(`UPDATE "Listing" SET "lowStockThreshold" = 99`);
    expect(
      (await db.query(`SELECT convalidated FROM pg_constraint WHERE conname = 'Listing_lowStockThreshold_range' AND conrelid = '"Listing"'::regclass`)).rows,
    ).toEqual([{ convalidated: true }]);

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
    expect((await db.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE column_name = 'lowStockThreshold'`)).rows[0].n).toBe(0);
    expect((await db.query(`SELECT "quantity", "reservedQuantity" FROM "Listing"`)).rows).toEqual([{ quantity: 2, reservedQuantity: 1 }]);

    // And the migration applies again.
    await db.query(migrationSql(MIGRATION));
    expect((await db.query(`SELECT "lowStockThreshold" FROM "Listing"`)).rows).toEqual([{ lowStockThreshold: 1 }]);
  });
});
