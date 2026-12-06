import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261206100700_optional_genre_language (story 04-07): a book's rayon and language
 * become optional, then its rollback gives every empty one the old defaults back. On a scratch
 * database of its own (`<test db>_genre_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20261206100700_optional_genre_language';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_genre_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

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
    await db.query(`INSERT INTO "Book" ("id", "slug", "title", "author", "rayon", "language", "updatedAt") VALUES
      ('00000000-0000-4000-8000-000000000011', 'ville-cruelle', 'Ville cruelle', 'Eza Boto', 'ESSAIS', 'en', now())`);
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('a book may have no genre nor language; the language CHECK holds; the rollback fills ROMANS / fr and NOT NULL comes back', async () => {
    await db.query(migrationSql(MIGRATION));
    // Existing values are kept.
    expect((await db.query(`SELECT "rayon"::text, "language" FROM "Book"`)).rows).toEqual([{ rayon: 'ESSAIS', language: 'en' }]);
    // A book written without them has none: no default.
    await db.query(`INSERT INTO "Book" ("id", "slug", "title", "author", "updatedAt") VALUES
      ('00000000-0000-4000-8000-000000000012', 'sans-genre', 'Sans genre', 'Anonyme', now())`);
    expect((await db.query(`SELECT "rayon", "language" FROM "Book" WHERE "slug" = 'sans-genre'`)).rows).toEqual([{ rayon: null, language: null }]);
    await expect(db.query(`UPDATE "Book" SET "language" = 'FRA' WHERE "slug" = 'sans-genre'`)).rejects.toThrow(/Book_language_iso/);

    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES
        (gen_random_uuid()::text, 'stub', now(), $1, 1), (gen_random_uuid()::text, 'stub', now(), $2, 1)`,
      [MIGRATION, before[before.length - 1]],
    );
    await db.query('BEGIN');
    await db.query(readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8'));
    await db.query('COMMIT');
    expect((await db.query(`SELECT "migration_name" FROM "_prisma_migrations"`)).rows).toEqual([{ migration_name: before[before.length - 1] }]);
    expect((await db.query(`SELECT "slug", "rayon"::text, "language" FROM "Book" ORDER BY "slug"`)).rows).toEqual([
      { slug: 'sans-genre', rayon: 'ROMANS', language: 'fr' },
      { slug: 'ville-cruelle', rayon: 'ESSAIS', language: 'en' },
    ]);
    const columns = await db.query(
      `SELECT column_name, is_nullable, column_default FROM information_schema.columns WHERE table_name = 'Book' AND column_name IN ('rayon', 'language') ORDER BY column_name`,
    );
    expect(columns.rows).toEqual([
      { column_name: 'language', is_nullable: 'NO', column_default: "'fr'::text" },
      { column_name: 'rayon', is_nullable: 'NO', column_default: "'ROMANS'::\"Rayon\"" },
    ]);

    // And the migration applies again.
    await db.query(migrationSql(MIGRATION));
    expect((await db.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'Book' AND column_name IN ('rayon', 'language') AND is_nullable = 'YES'`)).rows[0].n).toBe(2);
  });
});
