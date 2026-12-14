import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261214091000_draft_isbn_lookup (story 15-07): `ListingDraft.isbnLookup`, null on
 * existing drafts. Then its rollback (review 15-07, P3): the column dropped, the drafts kept, and the
 * migration applies again. On a scratch database of its own
 * (`<test db>_draft_isbn_lookup_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20261214091000_draft_isbn_lookup';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_draft_isbn_lookup_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000001711';
const STORE = '00000000-0000-4000-8000-000000001712';
const DRAFT = '00000000-0000-4000-8000-000000001713';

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
    await db.query(`INSERT INTO "User" ("id", "email", "name", "updatedAt") VALUES ('${USER}', 'draft-isbn-lookup-migration@example.com', 'Vendeur', now())`);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`);
    await db.query(`INSERT INTO "ListingDraft" ("id", "storeId", "createdBy", "updatedAt") VALUES ('${DRAFT}', '${STORE}', '${USER}', now())`);
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('adds isbnLookup, null on existing drafts; the rollback drops it, keeps the drafts, and the migration applies again', async () => {
    await db.query(migrationSql(MIGRATION));
    expect((await db.query(`SELECT "isbnLookup" FROM "ListingDraft"`)).rows).toEqual([{ isbnLookup: null }]);
    await db.query(`UPDATE "ListingDraft" SET "isbnLookup" = '{"status":"FOUND","source":"OPEN_LIBRARY"}'`);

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
    expect((await db.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'ListingDraft' AND column_name = 'isbnLookup'`)).rows[0].n).toBe(0);
    expect((await db.query(`SELECT "id" FROM "ListingDraft"`)).rows).toEqual([{ id: DRAFT }]);

    await db.query(migrationSql(MIGRATION));
    expect((await db.query(`SELECT "isbnLookup" FROM "ListingDraft"`)).rows).toEqual([{ isbnLookup: null }]);
  });
});
