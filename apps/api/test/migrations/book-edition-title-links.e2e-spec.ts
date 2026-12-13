import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261213140000_book_edition_title_links (story 15-05): `BookEdition.titleLinksStatus`
 * and `titleLinksCheckedAt`, null on existing editions (no backfill). Its CHECKs refuse a status
 * without an ISBN and a finished lookup without its date. Then its rollback: both columns and the
 * enum dropped, editions untouched, and the migration applies again. On a scratch database of its
 * own (`<test db>_title_links_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20261213140000_book_edition_title_links';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_title_links_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const BOOK = '00000000-0000-4000-8000-000000001551';
const WITH_ISBN = '00000000-0000-4000-8000-000000001552';
const NO_ISBN = '00000000-0000-4000-8000-000000001553';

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

  const editions = async () =>
    (await db.query(`SELECT "id", "isbn", "titleLinksStatus"::text AS status, "titleLinksCheckedAt" AS "checkedAt", "titleLinksAttempts" AS attempts FROM "BookEdition" ORDER BY "id"`)).rows;

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "Book" ("id", "slug", "title", "author", "updatedAt") VALUES ('${BOOK}', 'une-vie-de-boy', 'Une vie de boy', 'Ferdinand Oyono', now())`);
    await db.query(
      `INSERT INTO "BookEdition" ("id", "bookId", "isbn", "updatedAt") VALUES ('${WITH_ISBN}', '${BOOK}', '9782266261548', now()), ('${NO_ISBN}', '${BOOK}', NULL, now())`,
    );
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('leaves existing editions unqueued; its CHECKs hold; the rollback drops it and the migration applies again', async () => {
    await db.query(migrationSql(MIGRATION));
    expect(await editions()).toEqual([
      { id: WITH_ISBN, isbn: '9782266261548', status: null, checkedAt: null, attempts: 0 },
      { id: NO_ISBN, isbn: null, status: null, checkedAt: null, attempts: 0 },
    ]);

    await db.query('BEGIN');
    await refused(`UPDATE "BookEdition" SET "titleLinksStatus" = 'UNKNOWN' WHERE "id" = '${NO_ISBN}'`, 'BookEdition_titleLinks_isbn');
    await refused(`UPDATE "BookEdition" SET "titleLinksStatus" = 'NONE' WHERE "id" = '${WITH_ISBN}'`, 'BookEdition_titleLinks_dated');
    await refused(`UPDATE "BookEdition" SET "titleLinksStatus" = 'FOUND' WHERE "id" = '${WITH_ISBN}'`, 'BookEdition_titleLinks_dated');
    await refused(`UPDATE "BookEdition" SET "titleLinksAttempts" = -1 WHERE "id" = '${WITH_ISBN}'`, 'BookEdition_titleLinks_attempts');
    // Queued (no date yet), then found.
    await db.query(`UPDATE "BookEdition" SET "titleLinksStatus" = 'UNKNOWN' WHERE "id" = '${WITH_ISBN}'`);
    await db.query(`UPDATE "BookEdition" SET "titleLinksStatus" = 'FOUND', "titleLinksCheckedAt" = now() WHERE "id" = '${WITH_ISBN}'`);
    await refused(`UPDATE "BookEdition" SET "isbn" = NULL WHERE "id" = '${WITH_ISBN}'`, 'BookEdition_titleLinks_isbn');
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
    expect((await db.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'BookEdition' AND column_name LIKE 'titleLinks%'`)).rows[0].n).toBe(0);
    expect((await db.query(`SELECT to_regtype('"TitleLinksStatus"') AS t`)).rows).toEqual([{ t: null }]);
    expect((await db.query(`SELECT "id", "isbn" FROM "BookEdition" ORDER BY "id"`)).rows).toEqual([
      { id: WITH_ISBN, isbn: '9782266261548' },
      { id: NO_ISBN, isbn: null },
    ]);
    await db.query(migrationSql(MIGRATION));
  });
});
