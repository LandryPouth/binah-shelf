import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261201120000_catalogue_reference (story 06-02) on epic 01's data, then its
 * rollback: run on a scratch database of its own (`<test db>_migration_test`, created and
 * dropped here), built by replaying every migration before it, so the shared test database
 * and its seed are never touched.
 */
const MIGRATION = '20261201120000_catalogue_reference';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) =>
  readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
const before = readdirSync(`${PRISMA_DIR}migrations`, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name < MIGRATION)
  .map((entry) => entry.name)
  .sort();

/** Prisma's own bookkeeping table, as `migrate deploy` creates it: the rollback deletes its row. */
const PRISMA_MIGRATIONS_TABLE = `CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
  "id" VARCHAR(36) PRIMARY KEY, "checksum" VARCHAR(64) NOT NULL, "finished_at" TIMESTAMPTZ,
  "migration_name" VARCHAR(255) NOT NULL, "logs" TEXT, "rolled_back_at" TIMESTAMPTZ,
  "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(), "applied_steps_count" INTEGER NOT NULL DEFAULT 0)`;

function scratchUrl(): { url: string; admin: string; name: string } {
  const url = new URL(testDatabaseUrl());
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_migration_test`;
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
    // Epic 01's data: a book with an ISBN, two shops, a copy in each of the four old conditions.
    await db.query(`
      INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES
        ('00000000-0000-4000-8000-000000000001', 'page-237', 'Page 237', 'Bastos', now()),
        ('00000000-0000-4000-8000-000000000002', 'feuillets', 'Feuillets', 'Mvog-Ada', now());
      INSERT INTO "Book" ("id", "slug", "title", "author", "isbn", "updatedAt") VALUES
        ('00000000-0000-4000-8000-000000000011', 'le-vieux-negre', 'Le Vieux Nègre et la médaille', 'Ferdinand Oyono', '978-2-490155-00-0', now()),
        ('00000000-0000-4000-8000-000000000012', 'ville-cruelle', 'Ville cruelle', 'Eza Boto', NULL, now());
      INSERT INTO "Listing" ("id", "bookId", "storeId", "priceXaf", "condition", "quantity", "updatedAt") VALUES
        ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', 4500, 'NEW', 2, now()),
        ('00000000-0000-4000-8000-000000000022', '00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000002', 1500, 'FAIR', 1, now()),
        ('00000000-0000-4000-8000-000000000023', '00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000001', 2500, 'LIKE_NEW', 1, now()),
        ('00000000-0000-4000-8000-000000000024', '00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000002', 3000, 'GOOD', 0, now());
    `);
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  const conditions = async () =>
    Object.fromEntries(
      (
        await db.query<{ id: string; condition: string }>(
          `SELECT "id", "condition"::text FROM "Listing" ORDER BY "id"`,
        )
      ).rows.map((r) => [r.id.slice(-2), r.condition]),
    );

  it('FAIR becomes ACCEPTABLE, defaults set, no row lost; the rollback restores epic 01', async () => {
    await db.query(migrationSql(MIGRATION));

    expect(await conditions()).toEqual({
      '21': 'NEW',
      '22': 'ACCEPTABLE',
      '23': 'LIKE_NEW',
      '24': 'GOOD',
    });
    const books = await db.query(
      `SELECT "slug", "rayon"::text, "language", "publisher", "summary" FROM "Book" ORDER BY "slug"`,
    );
    expect(books.rows).toEqual([
      {
        slug: 'le-vieux-negre',
        rayon: 'ROMANS',
        language: 'fr',
        publisher: null,
        summary: null,
      },
      {
        slug: 'ville-cruelle',
        rayon: 'ROMANS',
        language: 'fr',
        publisher: null,
        summary: null,
      },
    ]);
    const stores = await db.query(`SELECT "city"::text FROM "Store"`);
    expect(stores.rows).toEqual([{ city: 'YAOUNDE' }, { city: 'YAOUNDE' }]);
    const types = await db.query(
      `SELECT enum_range(NULL::"BookCondition")::text[] AS "values"`,
    );
    expect(types.rows[0].values).toEqual([
      'NEW',
      'LIKE_NEW',
      'VERY_GOOD',
      'GOOD',
      'ACCEPTABLE',
    ]);

    // The publisher is searched; the author has its own normalised column; the ISBN's digits stay last.
    await db.query(
      `UPDATE "Book" SET "publisher" = 'Éditions Julliard' WHERE "slug" = 'le-vieux-negre'`,
    );
    const text = await db.query(
      `SELECT "searchText", "searchAuthor" FROM "Book" WHERE "slug" = 'le-vieux-negre'`,
    );
    expect(text.rows[0]).toEqual({
      searchText:
        'le vieux negre et la medaille ferdinand oyono editions julliard 9782490155000',
      searchAuthor: 'ferdinand oyono',
    });

    // No index on the rayon: the filter is applied after the words' join and the facets need every
    // rayon, so no plan could use one (review 06-02, P3-1).
    const rayonIndexes = await db.query(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'Book' AND indexdef LIKE '%(rayon)%'`,
    );
    expect(rayonIndexes.rows).toEqual([]);

    // The database refuses what the spec bounds: a summary over 1 200 characters, a language that is not ISO 639-1.
    await expect(
      db.query(`UPDATE "Book" SET "summary" = repeat('a', 1201)`),
    ).rejects.toThrow(/Book_summary_length/);
    await expect(
      db.query(`UPDATE "Book" SET "language" = 'fra'`),
    ).rejects.toThrow(/Book_language_iso/);

    // Rollback: four conditions again, ACCEPTABLE back to FAIR, a VERY_GOOD copy to GOOD; nothing lost.
    await db.query(
      `UPDATE "Listing" SET "condition" = 'VERY_GOOD' WHERE "id" = '00000000-0000-4000-8000-000000000023'`,
    );
    // The migration as `migrate deploy` records it (applied, finished), beside another one the rollback keeps.
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES
        (gen_random_uuid()::text, 'stub', now(), $1, 1), (gen_random_uuid()::text, 'stub', now(), $2, 1)`,
      [MIGRATION, before[before.length - 1]],
    );
    await db.query(
      readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8'),
    );
    // Prisma forgets the migration in the same transaction, so a later `migrate deploy` applies it again.
    const recorded = await db.query(
      `SELECT "migration_name" FROM "_prisma_migrations" ORDER BY "migration_name"`,
    );
    expect(recorded.rows).toEqual([
      { migration_name: before[before.length - 1] },
    ]);
    expect(await conditions()).toEqual({
      '21': 'NEW',
      '22': 'FAIR',
      '23': 'GOOD',
      '24': 'GOOD',
    });
    const columns = await db.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'Book' AND column_name IN ('rayon', 'publisher', 'searchAuthor')`,
    );
    expect(columns.rows).toEqual([]);
    const restored = await db.query(
      `SELECT "searchText" FROM "Book" WHERE "slug" = 'le-vieux-negre'`,
    );
    expect(restored.rows[0].searchText).toBe(
      'le vieux negre et la medaille ferdinand oyono 9782490155000',
    );
    // And the migration applies again on the rolled-back database.
    await db.query(migrationSql(MIGRATION));
    expect((await conditions())['22']).toBe('ACCEPTABLE');
  });
});
