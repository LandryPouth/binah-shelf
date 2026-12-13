import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261213120000_edition_cover (story 15-01): `EditionCover` and `Listing.useEditionCover`,
 * false on existing copies. Its CHECKs refuse a FOUND cover without its copy, a URL of another shape,
 * an ISBN-10. Then its rollback: both dropped, existing copies untouched, and the migration applies
 * again. On a scratch database of its own (`<test db>_edition_cover_migration_test`), built by
 * replaying every migration before it.
 */
const MIGRATION = '20261213120000_edition_cover';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_edition_cover_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const STORE = '00000000-0000-4000-8000-000000001501';
const BOOK = '00000000-0000-4000-8000-000000001502';
const EDITION = '00000000-0000-4000-8000-000000001503';
const LISTING = '00000000-0000-4000-8000-000000001504';
const URL_OK = 'https://res.cloudinary.com/binah/image/upload/c_limit,h_1600,w_1600/e_improve/f_auto,q_auto/v1/binah/covers/9782266261548';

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
    await db.query(`INSERT INTO "Book" ("id", "slug", "title", "author", "updatedAt") VALUES ('${BOOK}', 'ville-cruelle', 'Ville cruelle', 'Eza Boto', now())`);
    await db.query(`INSERT INTO "BookEdition" ("id", "bookId", "isbn", "updatedAt") VALUES ('${EDITION}', '${BOOK}', '9782266261548', now())`);
    // A copy published before the migration, with its photo.
    await db.query(
      `INSERT INTO "Listing" ("id", "bookId", "editionId", "storeId", "priceXaf", "condition", "photoUrl", "updatedAt")
       VALUES ('${LISTING}', '${BOOK}', '${EDITION}', '${STORE}', 2500, 'GOOD', '/seed/listings/ville-cruelle.webp', now())`,
    );
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('adds the covers empty and the choice false; its CHECKs hold; the rollback drops both and the migration applies again', async () => {
    await db.query(migrationSql(MIGRATION));
    expect((await db.query(`SELECT "useEditionCover", "photoUrl" FROM "Listing"`)).rows).toEqual([{ useEditionCover: false, photoUrl: '/seed/listings/ville-cruelle.webp' }]);
    expect((await db.query(`SELECT count(*)::int AS n FROM "EditionCover"`)).rows[0].n).toBe(0);

    await db.query('BEGIN');
    await refused(`INSERT INTO "EditionCover" ("isbn", "status", "checkedAt") VALUES ('9782266261548', 'FOUND', now())`, 'EditionCover_found_complete');
    await refused(`INSERT INTO "EditionCover" ("isbn", "status", "checkedAt") VALUES ('2266261548', 'NONE', now())`, 'EditionCover_isbn_13');
    await refused(
      `INSERT INTO "EditionCover" ("isbn", "status", "source", "sourceId", "url", "publicId", "width", "height", "checkedAt")
       VALUES ('9782266261548', 'FOUND', 'OPEN_LIBRARY', '2137711', 'https://covers.openlibrary.org/b/id/2137711-L.jpg', 'binah/covers/9782266261548', 600, 900, now())`,
      'EditionCover_url_allowed',
    );
    await refused(`INSERT INTO "EditionCover" ("isbn", "status", "url", "checkedAt") VALUES ('9782266261548', 'NONE', '${URL_OK}', now())`, 'EditionCover_found_complete');
    await db.query(
      `INSERT INTO "EditionCover" ("isbn", "status", "source", "sourceId", "url", "publicId", "width", "height", "checkedAt")
       VALUES ('9782266261548', 'FOUND', 'OPEN_LIBRARY', '2137711', '${URL_OK}', 'binah/covers/9782266261548', 600, 900, now())`,
    );
    await db.query(`UPDATE "Listing" SET "useEditionCover" = true WHERE "id" = '${LISTING}'`);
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
    expect((await db.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'Listing' AND column_name = 'useEditionCover'`)).rows[0].n).toBe(0);
    expect((await db.query(`SELECT to_regclass('"EditionCover"') AS t`)).rows).toEqual([{ t: null }]);
    expect((await db.query(`SELECT "photoUrl" FROM "Listing"`)).rows).toEqual([{ photoUrl: '/seed/listings/ville-cruelle.webp' }]);
    await db.query(migrationSql(MIGRATION));
  });
});
