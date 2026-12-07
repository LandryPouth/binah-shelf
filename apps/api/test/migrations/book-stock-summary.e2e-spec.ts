import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';
import { pgRun, recomputedSummary, storedSummary } from '../fixtures/stock-summary.js';

/**
 * Migration 20261207130000_book_stock_summary (story 05-06): the two summary tables, their
 * functions and triggers, and the backfill. On a database holding copies in every state, the
 * summary equals its recomputation once applied; the rollback removes every object it made, leaves
 * the app's tables as they were, and the migration applies again. On a scratch database of its own
 * (`<test db>_summary_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20261207130000_book_stock_summary';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_summary_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const id = (kind: number, n: number) => `00000000-0000-4000-8000-${String(kind * 1000 + n).padStart(12, '0')}`;
const SHOP_DOUALA = id(1, 1);
const SHOP_YAOUNDE = id(1, 2);
const SHOP_PENDING = id(1, 3);
const BOOKS = [1, 2, 3, 4, 5].map((n) => id(2, n));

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

  let listing = 0;
  const copy = (book: string, store: string, values: { price?: number; condition?: string; quantity?: number; held?: number; status?: string; at?: string }) =>
    db.query(
      `INSERT INTO "Listing" ("id", "bookId", "editionId", "storeId", "priceXaf", "condition", "quantity", "reservedQuantity", "status", "publishedAt", "createdAt", "updatedAt")
       VALUES ($1, $2, (SELECT "id" FROM "BookEdition" WHERE "bookId" = $2), $3, $4, $5::"BookCondition", $6, $7, $8::"ListingStatus", CASE WHEN $8 = 'DRAFT' THEN NULL ELSE now() END, $9::timestamp, now())`,
      [id(4, ++listing), book, store, values.price ?? 2500, values.condition ?? 'GOOD', values.quantity ?? 1, values.held ?? 0, values.status ?? 'PUBLISHED', values.at ?? '2026-11-01 10:00:00'],
    );

  /** Every table of the app with its row count, and the objects the migration owns. */
  const appTables = async () =>
    (
      await db.query(
        `SELECT c.relname AS "table", (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I', c.relname), false, true, '')))[1]::text::int AS "rows"
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname NOT IN ('BookStockSummary', 'BookOfferSummary', '_prisma_migrations') ORDER BY 1`,
      )
    ).rows;
  const owned = async () =>
    (
      await db.query(
        `SELECT (SELECT count(*)::int FROM pg_class WHERE relname IN ('BookStockSummary', 'BookOfferSummary')) AS "tables",
                (SELECT count(*)::int FROM pg_proc WHERE proname IN ('binah_refresh_book_stock', 'binah_listing_stock_changed', 'binah_store_stock_changed', 'binah_lock_book_keys', 'binah_lock_book_stock', 'binah_book_stock_changed')) AS "functions",
                (SELECT count(*)::int FROM pg_trigger WHERE NOT tgisinternal AND tgname LIKE '%stock_summary%') AS "triggers"`,
      )
    ).rows[0] as { tables: number; functions: number; triggers: number };

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(
      `INSERT INTO "Store" ("id", "slug", "name", "district", "city", "status", "updatedAt") VALUES
         ('${SHOP_DOUALA}', 'douala', 'Douala', 'Akwa', 'DOUALA', 'APPROVED', now()),
         ('${SHOP_YAOUNDE}', 'yaounde', 'Yaoundé', 'Bastos', 'YAOUNDE', 'APPROVED', now()),
         ('${SHOP_PENDING}', 'pending', 'En attente', 'Bastos', 'YAOUNDE', 'PENDING', now())`,
    );
    for (const [n, book] of BOOKS.entries()) {
      await db.query(`INSERT INTO "Book" ("id", "slug", "title", "author", "updatedAt") VALUES ($1, $2, $3, 'Auteur', now())`, [book, `livre-${n}`, `Livre ${n}`]);
      await db.query(`INSERT INTO "BookEdition" ("id", "bookId", "updatedAt") VALUES ($1, $2, now())`, [id(3, n), book]);
    }
    const [twoShops, oneConditionEach, onlyHidden, soldOut, tie] = BOOKS as [string, string, string, string, string];
    // Two shops, two conditions, a draft, a withdrawn copy, one fully held, one at 0.
    await copy(twoShops, SHOP_DOUALA, { price: 3000, condition: 'NEW' });
    await copy(twoShops, SHOP_DOUALA, { price: 2000, condition: 'GOOD', quantity: 3, held: 1 });
    await copy(twoShops, SHOP_YAOUNDE, { price: 1500, condition: 'GOOD', at: '2026-11-03 10:00:00' });
    await copy(twoShops, SHOP_YAOUNDE, { price: 900, status: 'DRAFT' });
    await copy(twoShops, SHOP_YAOUNDE, { price: 800, status: 'WITHDRAWN' });
    await copy(oneConditionEach, SHOP_YAOUNDE, { condition: 'ACCEPTABLE' });
    await copy(oneConditionEach, SHOP_YAOUNDE, { condition: 'LIKE_NEW', quantity: 2, held: 2 });
    // Only in a pending shop, or sold out: no summary row.
    await copy(onlyHidden, SHOP_PENDING, {});
    await copy(soldOut, SHOP_DOUALA, { quantity: 0 });
    // A tie on price and publication: the cover is the lower id.
    await copy(tie, SHOP_DOUALA, { price: 1000 });
    await copy(tie, SHOP_DOUALA, { price: 1000 });
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('backfills the summary from every copy, the rollback removes it and the migration applies again', async () => {
    const run = pgRun(db);
    const tablesBefore = await appTables();
    await db.query(migrationSql(MIGRATION));
    const applied = await storedSummary(run, BOOKS);
    expect(applied).toEqual(await recomputedSummary(run, BOOKS));
    expect(applied.books.map((b) => (b as { bookId: string }).bookId)).toEqual([BOOKS[0], BOOKS[1], BOOKS[4]]);
    expect(applied.books[0]).toMatchObject({ shopsCount: 2, minPriceXaf: 1500, maxPriceXaf: 3000, conditions: ['GOOD', 'NEW'], cities: ['DOUALA', 'YAOUNDE'] });
    expect(applied.books[2]).toMatchObject({ coverListingId: id(4, 10) });
    expect(await owned()).toEqual({ tables: 2, functions: 6, triggers: 5 });

    // The triggers follow a write at once.
    await db.query(`UPDATE "Store" SET "status" = 'APPROVED', "reviewedAt" = now() WHERE "id" = $1`, [SHOP_PENDING]);
    expect(await storedSummary(run, BOOKS)).toEqual(await recomputedSummary(run, BOOKS));
    await db.query(`UPDATE "Store" SET "status" = 'PENDING', "reviewedAt" = NULL WHERE "id" = $1`, [SHOP_PENDING]);
    // And a book's rayon or language changing (its copy in the summary).
    const [genre] = (await db.query(`SELECT "rayon", "language" FROM "Book" WHERE "id" = $1`, [BOOKS[0]])).rows;
    await db.query(`UPDATE "Book" SET "rayon" = 'ESSAIS', "language" = 'en' WHERE "id" = $1`, [BOOKS[0]]);
    expect(await storedSummary(run, BOOKS)).toEqual(await recomputedSummary(run, BOOKS));
    expect(await storedSummary(run, BOOKS)).toMatchObject({ books: [{ rayon: 'ESSAIS', language: 'en' }, {}, {}] });
    await db.query(`UPDATE "Book" SET "rayon" = $2, "language" = $3 WHERE "id" = $1`, [BOOKS[0], genre.rayon, genre.language]);

    // The rollback: every object gone, the app's tables as they were, the migration forgotten.
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES
        (gen_random_uuid()::text, 'stub', now(), $1, 1), (gen_random_uuid()::text, 'stub', now(), $2, 1)`,
      [MIGRATION, before[before.length - 1]],
    );
    await db.query('BEGIN');
    await db.query(readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8'));
    await db.query('COMMIT');
    expect(await owned()).toEqual({ tables: 0, functions: 0, triggers: 0 });
    expect(await appTables()).toEqual(tablesBefore);
    expect((await db.query(`SELECT "migration_name" FROM "_prisma_migrations"`)).rows).toEqual([{ migration_name: before[before.length - 1] }]);
    // A write with the summary gone needs nothing of it.
    await db.query(`UPDATE "Listing" SET "priceXaf" = "priceXaf" + 1`);
    await db.query(`UPDATE "Listing" SET "priceXaf" = "priceXaf" - 1`);

    // And it applies again, from the copies as they are.
    await db.query(migrationSql(MIGRATION));
    expect(await storedSummary(run, BOOKS)).toEqual(applied);
  });
});
