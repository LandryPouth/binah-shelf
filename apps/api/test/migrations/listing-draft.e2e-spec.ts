import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261214160000_listing_draft (story 15-06): `ListingDraft`, one open change per copy at
 * most, deleted with its shop, its account or its copy; its rollback drops the table; idempotent (renamed
 * from 20261213140000_listing_draft). On a scratch
 * database of its own, built by replaying every migration before it.
 */
const MIGRATION = '20261214160000_listing_draft';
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

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const STORE = id(1);
const BOOK = id(2);
const EDITION = id(3);
const LISTING = id(4);
const USER = id(5);

function scratchUrl(): { url: string; admin: string; name: string } {
  const url = new URL(testDatabaseUrl());
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_listing_draft_migration_test`;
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

  const count = async (sql: string) => (await db.query(sql)).rows[0].n as number;
  const draft = (listingId: string | null, extra = '') =>
    db.query(
      `INSERT INTO "ListingDraft" ("id", "storeId", "createdBy", "listingId", "updatedAt"${extra ? ', "photoUploadIds"' : ''})
       VALUES (gen_random_uuid(), '${STORE}', '${USER}', ${listingId ? `'${listingId}'` : 'NULL'}, now()${extra ? `, ${extra}` : ''})`,
    );

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "User" ("id", "email", "name", "updatedAt") VALUES ('${USER}', 'draft-migration@example.com', 'Vendeur', now())`);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`);
    await db.query(`INSERT INTO "Book" ("id", "slug", "title", "author", "updatedAt") VALUES ('${BOOK}', 'ville-cruelle', 'Ville cruelle', 'Eza Boto', now())`);
    await db.query(`INSERT INTO "BookEdition" ("id", "bookId", "updatedAt") VALUES ('${EDITION}', '${BOOK}', now())`);
    await db.query(
      `INSERT INTO "Listing" ("id", "bookId", "editionId", "storeId", "priceXaf", "condition", "quantity", "updatedAt")
       VALUES ('${LISTING}', '${BOOK}', '${EDITION}', '${STORE}', 2500, 'GOOD', 1, now())`,
    );
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('new-copy drafts are many, a copy has one open change, a copy deleted takes it along; the rollback drops the table; it applies again', async () => {
    await db.query(migrationSql(MIGRATION));
    // Half filled: an empty book and copy are a draft.
    await draft(null);
    await draft(null);
    await draft(LISTING);
    await expect(draft(LISTING)).rejects.toThrow(/ListingDraft_listingId_key/);
    // Six photos at most, as on a copy.
    await expect(draft(null, `ARRAY[${Array.from({ length: 7 }, (_, n) => `'${id(20 + n)}'::uuid`).join(',')}]`)).rejects.toThrow(/ListingDraft_photos_max/);
    await expect(db.query(`UPDATE "ListingDraft" SET "book" = '[]'::jsonb`)).rejects.toThrow(/ListingDraft_book_object/);
    expect(await count(`SELECT count(*)::int AS n FROM "ListingDraft"`)).toBe(3);
    // The copy deleted (an old draft listing): its open change goes with it.
    await db.query(`DELETE FROM "Listing" WHERE "id" = '${LISTING}'`);
    expect(await count(`SELECT count(*)::int AS n FROM "ListingDraft" WHERE "listingId" IS NOT NULL`)).toBe(0);
    // The shop deleted: its drafts go with it.
    await db.query(`DELETE FROM "Store" WHERE "id" = '${STORE}'`);
    expect(await count(`SELECT count(*)::int AS n FROM "ListingDraft"`)).toBe(0);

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
    expect(await count(`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name = 'ListingDraft'`)).toBe(0);

    await db.query(migrationSql(MIGRATION));
    expect(await count(`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name = 'ListingDraft'`)).toBe(1);
    // Renamed from 20261213140000_listing_draft (14/12): a database that applied the old name runs it
    // again under the new one, without error, and keeps its rules.
    await db.query(migrationSql(MIGRATION));
    await db.query(`INSERT INTO "User" ("id", "email", "name", "updatedAt") VALUES ('${id(6)}', 'draft-migration-2@example.com', 'Vendeur', now())`);
    await expect(
      db.query(`INSERT INTO "ListingDraft" ("id", "storeId", "createdBy", "updatedAt") VALUES (gen_random_uuid(), '${id(7)}', '${id(6)}', now())`),
    ).rejects.toThrow(/ListingDraft_storeId_fkey/);
    expect(await count(`SELECT count(*)::int AS n FROM pg_indexes WHERE tablename = 'ListingDraft'`)).toBe(4);
  });

  it('schema.prisma declares the indexes the migration makes, so a generated migration keeps them', () => {
    const schema = readFileSync(`${PRISMA_DIR}schema.prisma`, 'utf8');
    const model = schema.slice(schema.indexOf('model ListingDraft {'));
    const body = model.slice(0, model.indexOf('\n}'));
    expect(body).toMatch(/@@unique\(\[listingId\]\)/);
    expect(body).toMatch(/@@index\(\[storeId, updatedAt\]\)/);
    expect(body).toMatch(/@@index\(\[photoUploadIds\], type: Gin\)/);
    expect(migrationSql(MIGRATION)).toMatch(/CREATE INDEX IF NOT EXISTS "ListingDraft_photoUploadIds_idx" ON "ListingDraft" USING GIN \("photoUploadIds"\)/);
  });
});
