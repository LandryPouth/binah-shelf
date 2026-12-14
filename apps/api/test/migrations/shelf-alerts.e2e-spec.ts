import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261214130000_shelf_alerts (story 11-06): the kept copies already there start from
 * their copy as it is (price, and in stock by rule P3 in an approved shop), so nothing that
 * happened before is announced, and code from before the story can still keep a copy; then its rollback, in one transaction, drops what it added and
 * forgets the migration, which applies again. On a scratch database of its own, built by
 * replaying every migration before it.
 */
const MIGRATION = '20261214130000_shelf_alerts';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) => readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
const rollbackSql = readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8');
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_shelf_alerts_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const id = (n: number) => `00000000-0000-4000-8000-0000000011${String(n).padStart(2, '0')}`;
const READER = id(60);
const OPEN_SHOP = id(61);
const PENDING_SHOP = id(62);
const BOOK = id(63);
const EDITION = id(64);
const IN_STOCK = id(65);
const HELD = id(66);
const WITHDRAWN = id(67);
const PENDING = id(68);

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

  const baselines = async () =>
    (await db.query(`SELECT "listingId", "seenPriceXaf", "seenInStock" FROM "ShelfItem" ORDER BY "listingId"`)).rows as { listingId: string; seenPriceXaf: number | null; seenInStock: boolean | null }[];
  const columns = async () =>
    (await db.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'ShelfItem' AND column_name IN ('seenPriceXaf', 'seenInStock', 'droppedFromXaf') ORDER BY column_name`)).rows.map(
      (row) => row.column_name,
    );

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(PRISMA_MIGRATIONS_TABLE);
    // A reader's shelf before the migration: a copy in stock, one held whole by a cart, one
    // withdrawn, and one of a shop not approved.
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${READER}', 'Aïcha', 'aicha-1106@example.test', now())`);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "status", "updatedAt") VALUES
      ('${OPEN_SHOP}', 'page-237-1106', 'Page 237', 'Bastos', 'APPROVED', now()),
      ('${PENDING_SHOP}', 'feuillets-1106', 'Feuillets', 'Bastos', 'PENDING', now())`);
    await db.query(`INSERT INTO "Book" ("id", "slug", "title", "author", "updatedAt") VALUES ('${BOOK}', 'americanah-1106', 'Americanah', 'Chimamanda Ngozi Adichie', now())`);
    await db.query(`INSERT INTO "BookEdition" ("id", "bookId", "updatedAt") VALUES ('${EDITION}', '${BOOK}', now())`);
    await db.query(`INSERT INTO "Listing" ("id", "bookId", "editionId", "storeId", "priceXaf", "condition", "quantity", "reservedQuantity", "status", "updatedAt") VALUES
      ('${IN_STOCK}', '${BOOK}', '${EDITION}', '${OPEN_SHOP}', 9000, 'GOOD', 2, 1, 'PUBLISHED', now()),
      ('${HELD}', '${BOOK}', '${EDITION}', '${OPEN_SHOP}', 7500, 'GOOD', 1, 1, 'PUBLISHED', now()),
      ('${WITHDRAWN}', '${BOOK}', '${EDITION}', '${OPEN_SHOP}', 6000, 'GOOD', 3, 0, 'WITHDRAWN', now()),
      ('${PENDING}', '${BOOK}', '${EDITION}', '${PENDING_SHOP}', 5000, 'GOOD', 3, 0, 'PUBLISHED', now())`);
    await db.query(`INSERT INTO "ShelfItem" ("userId", "listingId") VALUES ('${READER}', '${IN_STOCK}'), ('${READER}', '${HELD}'), ('${READER}', '${WITHDRAWN}'), ('${READER}', '${PENDING}')`);
    await db.query(migrationSql(MIGRATION));
    await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "migration_name", "finished_at", "applied_steps_count") VALUES (gen_random_uuid(), 'x', '${MIGRATION}', now(), 1)`);
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('fills the kept copies from their copy as it is now', async () => {
    expect(await baselines()).toEqual([
      { listingId: IN_STOCK, seenPriceXaf: 9000, seenInStock: true },
      { listingId: HELD, seenPriceXaf: 7500, seenInStock: false },
      // No one may reach them: they start in stock, so the copy put back on sale, or its shop
      // approved, is never itself a « back in stock » (review 11-06 round 2).
      { listingId: WITHDRAWN, seenPriceXaf: 6000, seenInStock: true },
      { listingId: PENDING, seenPriceXaf: 5000, seenInStock: true },
    ]);
    // Code from before the story (a deploy window, a revert) still keeps a copy: both stay null, for the sweep to set.
    await db.query(`DELETE FROM "ShelfItem" WHERE "listingId" = '${HELD}'`);
    await db.query(`INSERT INTO "ShelfItem" ("userId", "listingId") VALUES ('${READER}', '${HELD}')`);
    expect((await baselines()).find((row) => row.listingId === HELD)).toEqual({ listingId: HELD, seenPriceXaf: null, seenInStock: null });
  });

  it('rolls back in one transaction, and applies again', async () => {
    await db.query('BEGIN');
    await db.query(rollbackSql);
    await db.query('COMMIT');
    expect(await columns()).toEqual([]);
    expect((await db.query(`SELECT count(*)::int AS n FROM "ShelfItem"`)).rows[0].n).toBe(4);
    expect((await db.query(`SELECT count(*)::int AS n FROM "_prisma_migrations" WHERE "migration_name" = '${MIGRATION}'`)).rows[0].n).toBe(0);
    await db.query(migrationSql(MIGRATION));
    expect(await columns()).toEqual(['droppedFromXaf', 'seenInStock', 'seenPriceXaf']);
  });
});
