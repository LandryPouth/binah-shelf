import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261215020000_listing_reports (story 10-05): `ListingReport`, one open report per reader
 * and copy (partial unique index), the note's CHECKs; then its rollback, in one transaction: the table
 * and its types go, the copies stay, and the migration applies again. On a scratch database of its own
 * (`<test db>_reports_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20261215020000_listing_reports';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) =>
  readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_reports_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const SHOP = '00000000-0000-4000-8000-000000001051';
const BOOK = '00000000-0000-4000-8000-000000001052';
const EDITION = '00000000-0000-4000-8000-000000001053';
const COPY = '00000000-0000-4000-8000-000000001054';
const READER = '00000000-0000-4000-8000-000000001055';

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

  const insert = (reason: string, note: string | null, closed = false) =>
    db.query(
      `INSERT INTO "ListingReport" ("id", "listingId", "reporterId", "reason", "note", "closedAt", "outcome")
       VALUES (gen_random_uuid(), $1, $2, $3::"ListingReportReason", $4, $5, $6::"ListingReportOutcome")`,
      [
        COPY,
        READER,
        reason,
        note,
        closed ? new Date() : null,
        closed ? 'DISMISSED' : null,
      ],
    );
  const tableExists = async () =>
    (await db.query(`SELECT to_regclass('"ListingReport"') AS t`)).rows[0].t !==
    null;

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(
      `INSERT INTO "User" ("id", "email", "name", "updatedAt") VALUES ('${READER}', 'aicha@example.com', 'Aïcha', now())`,
    );
    await db.query(
      `INSERT INTO "Store" ("id", "slug", "name", "district", "city", "status", "updatedAt") VALUES ('${SHOP}', 'feuillets', 'Feuillets', 'Bastos', 'YAOUNDE', 'APPROVED', now())`,
    );
    await db.query(
      `INSERT INTO "Book" ("id", "slug", "title", "author", "updatedAt") VALUES ('${BOOK}', 'ville-cruelle', 'Ville cruelle', 'Mongo Beti', now())`,
    );
    await db.query(
      `INSERT INTO "BookEdition" ("id", "bookId", "updatedAt") VALUES ('${EDITION}', '${BOOK}', now())`,
    );
    await db.query(
      `INSERT INTO "Listing" ("id", "bookId", "editionId", "storeId", "priceXaf", "condition", "quantity", "status", "publishedAt", "updatedAt") VALUES ('${COPY}', '${BOOK}', '${EDITION}', '${SHOP}', 4300, 'GOOD', 2, 'PUBLISHED', now(), now())`,
    );
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('one open report per reader and copy, the note bounded and required for OTHER; the rollback drops it all, keeps the copy, and the migration applies again', async () => {
    await db.query(migrationSql(MIGRATION));
    await insert('OTHER_COPY_PHOTOS', null);
    await expect(insert('PIRATED', null)).rejects.toThrow(
      /ListingReport_open_per_reader/,
    );
    // Closed ones do not count: the reader may report again once the owner closed theirs.
    await insert('PIRATED', null, true);
    await db.query(
      `UPDATE "ListingReport" SET "closedAt" = now(), "outcome" = 'DISMISSED' WHERE "closedAt" IS NULL`,
    );
    await insert('OTHER', 'Couverture d’une autre édition');
    await db.query(`DELETE FROM "ListingReport" WHERE "closedAt" IS NULL`);
    await expect(insert('OTHER', null)).rejects.toThrow(
      /ListingReport_other_has_note/,
    );
    await expect(insert('PIRATED', '')).rejects.toThrow(
      /ListingReport_note_length/,
    );
    await expect(insert('PIRATED', 'x'.repeat(301))).rejects.toThrow(
      /ListingReport_note_length/,
    );
    await expect(
      db.query(
        `UPDATE "ListingReport" SET "outcome" = NULL WHERE "closedAt" IS NOT NULL`,
      ),
    ).rejects.toThrow(/ListingReport_closed_whole/);

    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES (gen_random_uuid()::text, 'stub', now(), $1, 1)`,
      [MIGRATION],
    );
    await db.query('BEGIN');
    await db.query(
      readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8'),
    );
    await db.query('COMMIT');
    expect(
      (
        await db.query(
          `SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = $1`,
          [MIGRATION],
        )
      ).rowCount,
    ).toBe(0);
    expect(await tableExists()).toBe(false);
    expect(
      (
        await db.query(
          `SELECT 1 FROM pg_type WHERE typname IN ('ListingReportReason', 'ListingReportOutcome')`,
        )
      ).rowCount,
    ).toBe(0);
    expect(
      (
        await db.query(
          `SELECT "status"::text AS s FROM "Listing" WHERE "id" = $1`,
          [COPY],
        )
      ).rows,
    ).toEqual([{ s: 'PUBLISHED' }]);

    await db.query(migrationSql(MIGRATION));
    expect(await tableExists()).toBe(true);
    await insert('MISLEADING_CONDITION', null);
  });
});
