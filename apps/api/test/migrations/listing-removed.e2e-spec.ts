import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { pgRun, recomputedSummary, storedSummary } from '../fixtures/stock-summary.js';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261214150000_listing_removed (story 10-04): the REMOVED status, out of the book stock
 * summary like any copy not PUBLISHED; then its rollback, in one transaction: a removed copy goes back
 * to WITHDRAWN (a never-published one to DRAFT), the value goes, the summary's triggers still work, and the migration applies again.
 * On a scratch database of its own (`<test db>_removed_migration_test`), built by replaying every
 * migration before it.
 */
const MIGRATION = '20261214150000_listing_removed';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_removed_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const SHOP = '00000000-0000-4000-8000-000000001041';
const BOOK = '00000000-0000-4000-8000-000000001042';
const EDITION = '00000000-0000-4000-8000-000000001043';
const COPY = '00000000-0000-4000-8000-000000001044';
const OTHER = '00000000-0000-4000-8000-000000001045';
/** A draft never published, removed by the owner: the rollback must not make it sellable (review round 2, P3-2). */
const NEVER_PUBLISHED = '00000000-0000-4000-8000-000000001046';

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

  const enumValues = async () =>
    (await db.query(`SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'ListingStatus' ORDER BY e.enumsortorder`)).rows.map(
      (r: { enumlabel: string }) => r.enumlabel,
    );
  const statuses = async () => (await db.query(`SELECT "status"::text AS status FROM "Listing" ORDER BY "id"`)).rows.map((r: { status: string }) => r.status);
  /** The book's stored summary equals its recomputation (story 05-06); answers its number of offers. */
  const summaryHolds = async () => {
    const run = pgRun(db);
    expect(await storedSummary(run, [BOOK])).toEqual(await recomputedSummary(run, [BOOK]));
    return (await db.query(`SELECT count(*)::int AS n FROM "BookOfferSummary" WHERE "bookId" = $1`, [BOOK])).rows[0].n as number;
  };

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "city", "status", "updatedAt") VALUES ('${SHOP}', 'feuillets', 'Feuillets', 'Bastos', 'YAOUNDE', 'APPROVED', now())`);
    await db.query(`INSERT INTO "Book" ("id", "slug", "title", "author", "updatedAt") VALUES ('${BOOK}', 'ville-cruelle', 'Ville cruelle', 'Mongo Beti', now())`);
    await db.query(`INSERT INTO "BookEdition" ("id", "bookId", "updatedAt") VALUES ('${EDITION}', '${BOOK}', now())`);
    for (const [id, price] of [[COPY, 4300], [OTHER, 5000]] as const)
      await db.query(
        `INSERT INTO "Listing" ("id", "bookId", "editionId", "storeId", "priceXaf", "condition", "quantity", "status", "publishedAt", "updatedAt") VALUES ($1, '${BOOK}', '${EDITION}', '${SHOP}', $2, 'GOOD', 2, 'PUBLISHED', now(), now())`,
        [id, price],
      );
    await db.query(
      `INSERT INTO "Listing" ("id", "bookId", "editionId", "storeId", "priceXaf", "condition", "quantity", "status", "publishedAt", "updatedAt") VALUES ($1, '${BOOK}', '${EDITION}', '${SHOP}', 3000, 'GOOD', 1, 'DRAFT', NULL, now())`,
      [NEVER_PUBLISHED],
    );
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('a removed copy leaves the stock summary; the rollback makes it WITHDRAWN (or DRAFT, never published), drops the value, and the migration applies again', async () => {
    await db.query(migrationSql(MIGRATION));
    expect(await enumValues()).toEqual(['DRAFT', 'PUBLISHED', 'WITHDRAWN', 'REMOVED']);
    expect(await summaryHolds()).toBeGreaterThan(0);
    await db.query(`UPDATE "Listing" SET "status" = 'REMOVED' WHERE "id" = ANY($1::uuid[])`, [[COPY, NEVER_PUBLISHED]]);
    // Out of the summary like a withdrawn copy, the other copy still counted.
    expect(await summaryHolds()).toBeGreaterThan(0);
    expect((await db.query(`SELECT "minPriceXaf" FROM "BookStockSummary" WHERE "bookId" = $1`, [BOOK])).rows).toEqual([{ minPriceXaf: 5000 }]);

    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES (gen_random_uuid()::text, 'stub', now(), $1, 1)`, [
      MIGRATION,
    ]);
    await db.query('BEGIN');
    await db.query(readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8'));
    await db.query('COMMIT');
    expect((await db.query(`SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = $1`, [MIGRATION])).rowCount).toBe(0);
    expect(await enumValues()).toEqual(['DRAFT', 'PUBLISHED', 'WITHDRAWN']);
    // A copy once published comes back WITHDRAWN; one never published comes back a DRAFT, never offered to « Remettre en ligne ».
    expect(await statuses()).toEqual(['WITHDRAWN', 'PUBLISHED', 'DRAFT']);
    expect((await db.query(`SELECT column_default FROM information_schema.columns WHERE table_name = 'Listing' AND column_name = 'status'`)).rows[0].column_default).toMatch(/PUBLISHED/);
    await expect(db.query(`UPDATE "Listing" SET "publishedAt" = NULL WHERE "id" = $1`, [OTHER])).rejects.toThrow(/Listing_published_dated/);
    // The summary's triggers still run on the rebuilt type.
    await db.query(`UPDATE "Listing" SET "status" = 'PUBLISHED' WHERE "id" = $1`, [COPY]);
    expect(await summaryHolds()).toBeGreaterThan(0);

    // And it applies again.
    await db.query(migrationSql(MIGRATION));
    await db.query(`UPDATE "Listing" SET "status" = 'REMOVED' WHERE "id" = $1`, [COPY]);
    expect(await statuses()).toEqual(['REMOVED', 'PUBLISHED', 'DRAFT']);
  });
});
