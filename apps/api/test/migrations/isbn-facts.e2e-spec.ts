import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261214180000_isbn_facts (story 15-07): `IsbnFacts`, `IsbnFactsReport` and
 * `BookEdition.factsSource` (SELLER on every existing edition). Its CHECKs refuse a FOUND row without
 * a title and an author, a NONE row holding a fact, an ISBN-10, a source key of another shape, an
 * unknown fact name, a second open report of one shop for one ISBN. Then its rollback: all dropped,
 * existing editions untouched, and the migration applies again. On a scratch database of its own
 * (`<test db>_isbn_facts_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20261214180000_isbn_facts';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_isbn_facts_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const STORE = '00000000-0000-4000-8000-000000001701';
const BOOK = '00000000-0000-4000-8000-000000001702';
const EDITION = '00000000-0000-4000-8000-000000001703';
const REPORT_A = '00000000-0000-4000-8000-000000001704';
const REPORT_B = '00000000-0000-4000-8000-000000001705';
const ISBN = '9781544512280';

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

  async function refused(sql: string, constraint: string): Promise<void> {
    await db.query('SAVEPOINT s');
    await expect(db.query(sql)).rejects.toThrow(constraint);
    await db.query('ROLLBACK TO SAVEPOINT s');
  }

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`);
    await db.query(`INSERT INTO "Book" ("id", "slug", "title", "author", "updatedAt") VALUES ('${BOOK}', 'cant-hurt-me', 'Can''t Hurt Me', 'David Goggins', now())`);
    await db.query(`INSERT INTO "BookEdition" ("id", "bookId", "isbn", "updatedAt") VALUES ('${EDITION}', '${BOOK}', '${ISBN}', now())`);
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('marks existing editions SELLER; its CHECKs and one open report hold; the rollback drops all and the migration applies again', async () => {
    await db.query(migrationSql(MIGRATION));
    expect((await db.query(`SELECT "factsSource", "factsSourceId" FROM "BookEdition"`)).rows).toEqual([{ factsSource: 'SELLER', factsSourceId: null }]);

    await db.query('BEGIN');
    await refused(`INSERT INTO "IsbnFacts" ("isbn", "status", "source", "title", "checkedAt") VALUES ('${ISBN}', 'FOUND', 'OPEN_LIBRARY', 'Can''t Hurt Me', now())`, 'IsbnFacts_found_complete');
    await refused(`INSERT INTO "IsbnFacts" ("isbn", "status", "source", "title", "author", "checkedAt") VALUES ('${ISBN}', 'FOUND', 'SELLER', 'T', 'A', now())`, 'IsbnFacts_found_complete');
    await refused(`INSERT INTO "IsbnFacts" ("isbn", "status", "pages", "checkedAt") VALUES ('${ISBN}', 'NONE', 300, now())`, 'IsbnFacts_found_complete');
    await refused(`INSERT INTO "IsbnFacts" ("isbn", "status", "checkedAt") VALUES ('1544512287', 'NONE', now())`, 'IsbnFacts_isbn_13');
    await refused(
      `INSERT INTO "IsbnFacts" ("isbn", "status", "source", "sourceId", "title", "author", "checkedAt") VALUES ('${ISBN}', 'FOUND', 'OPEN_LIBRARY', 'https://evil.example/x', 'T', 'A', now())`,
      'IsbnFacts_sourceId_shape',
    );
    await refused(`INSERT INTO "IsbnFacts" ("isbn", "status", "source", "title", "author", "pages", "checkedAt") VALUES ('${ISBN}', 'FOUND', 'ADMIN', 'T', 'A', 0, now())`, 'IsbnFacts_pages_range');
    await refused(`UPDATE "BookEdition" SET "factsSourceId" = '/works/OL1W'`, 'BookEdition_factsSourceId_shape');
    await db.query(
      `INSERT INTO "IsbnFacts" ("isbn", "status", "source", "sourceId", "title", "author", "publisher", "publishedYear", "pages", "language", "checkedAt")
       VALUES ('${ISBN}', 'FOUND', 'OPEN_LIBRARY', '/books/OL26975437M', 'Can''t Hurt Me', 'David Goggins', 'Lioncrest Publishing', 2018, 366, 'en', now())`,
    );
    await refused(`INSERT INTO "IsbnFactsReport" ("id", "isbn", "storeId", "fields") VALUES ('${REPORT_A}', '${ISBN}', '${STORE}', '{}')`, 'IsbnFactsReport_fields_known');
    await refused(`INSERT INTO "IsbnFactsReport" ("id", "isbn", "storeId", "fields") VALUES ('${REPORT_A}', '${ISBN}', '${STORE}', '{isbn}')`, 'IsbnFactsReport_fields_known');
    await refused(`INSERT INTO "IsbnFactsReport" ("id", "isbn", "storeId", "fields", "status") VALUES ('${REPORT_A}', '${ISBN}', '${STORE}', '{title}', 'CORRECTED')`, 'IsbnFactsReport_closed_dated');
    await db.query(`INSERT INTO "IsbnFactsReport" ("id", "isbn", "storeId", "fields", "note") VALUES ('${REPORT_A}', '${ISBN}', '${STORE}', '{title,author}', 'Le titre est faux')`);
    await refused(`INSERT INTO "IsbnFactsReport" ("id", "isbn", "storeId", "fields") VALUES ('${REPORT_B}', '${ISBN}', '${STORE}', '{pages}')`, 'IsbnFactsReport_one_open');
    // Once closed, the shop may report again.
    await db.query(`UPDATE "IsbnFactsReport" SET "status" = 'CORRECTED', "closedAt" = now() WHERE "id" = '${REPORT_A}'`);
    await db.query(`INSERT INTO "IsbnFactsReport" ("id", "isbn", "storeId", "fields") VALUES ('${REPORT_B}', '${ISBN}', '${STORE}', '{pages}')`);
    await db.query(`UPDATE "BookEdition" SET "factsSource" = 'OPEN_LIBRARY', "factsSourceId" = '/books/OL26975437M'`);
    await db.query('COMMIT');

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
    expect((await db.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'BookEdition' AND column_name LIKE 'facts%'`)).rows[0].n).toBe(0);
    expect((await db.query(`SELECT to_regclass('"IsbnFacts"') AS a, to_regclass('"IsbnFactsReport"') AS b`)).rows).toEqual([{ a: null, b: null }]);
    expect((await db.query(`SELECT "isbn" FROM "BookEdition"`)).rows).toEqual([{ isbn: ISBN }]);
    await db.query(migrationSql(MIGRATION));
  });
});
