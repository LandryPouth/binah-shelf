import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261206120000_stock_movements (story 05-01): the movements table, one opening
 * balance per copy in stock (none for a copy at 0), the ceiling 999; then its rollback, refused
 * while a copy holds more than 99, and the migration applies again. On a scratch database of its
 * own (`<test db>_stock_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20261206120000_stock_movements';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_stock_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const STORE = '00000000-0000-4000-8000-000000000101';
const BOOK = '00000000-0000-4000-8000-000000000201';
const EDITION = '00000000-0000-4000-8000-000000000301';
const L = (n: number) => `00000000-0000-4000-8000-00000000040${n}`;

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
    // Three copies in stock (one a draft, one withdrawn) and one at 0, created on known days.
    await db.query(
      `INSERT INTO "Listing" ("id", "bookId", "editionId", "storeId", "priceXaf", "condition", "quantity", "status", "publishedAt", "createdAt", "updatedAt") VALUES
        ('${L(1)}', '${BOOK}', '${EDITION}', '${STORE}', 5500, 'NEW', 1, 'PUBLISHED', now(), '2026-11-28 09:00', now()),
        ('${L(2)}', '${BOOK}', '${EDITION}', '${STORE}', 2500, 'GOOD', 12, 'DRAFT', NULL, '2026-11-29 10:00', now()),
        ('${L(3)}', '${BOOK}', '${EDITION}', '${STORE}', 2000, 'VERY_GOOD', 0, 'PUBLISHED', now(), '2026-11-30 11:00', now()),
        ('${L(4)}', '${BOOK}', '${EDITION}', '${STORE}', 3000, 'LIKE_NEW', 99, 'WITHDRAWN', now(), '2026-12-01 12:00', now())`,
    );
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('every listing in stock has its opening balance; the ceiling is 999; the rollback reverses it', async () => {
    await db.query(migrationSql(MIGRATION));
    const openings = await db.query(
      `SELECT "listingId", "storeId", "type"::text, "reason", "delta", "quantityAfter", "note", "actorId", to_char("createdAt", 'YYYY-MM-DD HH24:MI') AS "at"
       FROM "StockMovement" ORDER BY "listingId"`,
    );
    const opening = (listingId: string, quantity: number, at: string) => ({ listingId, storeId: STORE, type: 'OPENING_BALANCE', reason: null, delta: quantity, quantityAfter: quantity, note: null, actorId: null, at });
    expect(openings.rows).toEqual([opening(L(1), 1, '2026-11-28 09:00'), opening(L(2), 12, '2026-11-29 10:00'), opening(L(4), 99, '2026-12-01 12:00')]);
    // Quantities are untouched; up to 999 now, not beyond.
    expect((await db.query(`SELECT "quantity" FROM "Listing" ORDER BY "id"`)).rows.map((r) => r.quantity)).toEqual([1, 12, 0, 99]);
    await db.query(`UPDATE "Listing" SET "quantity" = 999 WHERE "id" = '${L(3)}'`);
    await expect(db.query(`UPDATE "Listing" SET "quantity" = 1000 WHERE "id" = '${L(3)}'`)).rejects.toThrow(/Listing_quantity_max/);

    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES
        (gen_random_uuid()::text, 'stub', now(), $1, 1), (gen_random_uuid()::text, 'stub', now(), $2, 1)`,
      [MIGRATION, before[before.length - 1]],
    );
    const rollback = readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8');
    // A copy above 99 stops the rollback, and nothing of it lands.
    await db.query('BEGIN');
    await expect(db.query(rollback)).rejects.toThrow(/more than 99/);
    await db.query('ROLLBACK');
    expect((await db.query(`SELECT count(*)::int AS n FROM "StockMovement"`)).rows[0].n).toBe(3);

    await db.query(`UPDATE "Listing" SET "quantity" = 99 WHERE "id" = '${L(3)}'`);
    await db.query('BEGIN');
    await db.query(rollback);
    await db.query('COMMIT');
    expect((await db.query(`SELECT "migration_name" FROM "_prisma_migrations"`)).rows).toEqual([{ migration_name: before[before.length - 1] }]);
    expect((await db.query(`SELECT to_regclass('"StockMovement"') AS t`)).rows[0].t).toBeNull();
    expect((await db.query(`SELECT count(*)::int AS n FROM pg_type WHERE typname IN ('StockMovementType', 'StockReason')`)).rows[0].n).toBe(0);
    // Quantities stay as they were; the old ceiling is back.
    expect((await db.query(`SELECT "quantity" FROM "Listing" ORDER BY "id"`)).rows.map((r) => r.quantity)).toEqual([1, 12, 99, 99]);
    await expect(db.query(`UPDATE "Listing" SET "quantity" = 100 WHERE "id" = '${L(1)}'`)).rejects.toThrow(/Listing_quantity_max/);

    // And the migration applies again, opening every copy in stock.
    await db.query(migrationSql(MIGRATION));
    expect((await db.query(`SELECT count(*)::int AS n FROM "StockMovement" WHERE "type" = 'OPENING_BALANCE'`)).rows[0].n).toBe(4);
  });
});
