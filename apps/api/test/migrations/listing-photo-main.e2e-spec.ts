import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261213100000_listing_photo_main (story 15-02): `ListingPhoto.isMain`, at most one per
 * copy (partial unique index); its rollback forgets the choice and puts `Listing.photoUrl` back to
 * each copy's first photo. On a scratch database of its own, built by replaying every migration before it.
 */
const MIGRATION = '20261213100000_listing_photo_main';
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

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const STORE = id(1);
const BOOK = id(2);
const EDITION = id(3);
const LISTING = id(4);
const UPLOADS = [id(11), id(12), id(13)];
const urlOf = (n: number) =>
  `https://res.cloudinary.com/binah/image/upload/v1/listings/photo-${n}`;

function scratchUrl(): { url: string; admin: string; name: string } {
  const url = new URL(testDatabaseUrl());
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_photo_main_migration_test`;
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
    await db.query(
      `INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`,
    );
    await db.query(
      `INSERT INTO "Book" ("id", "slug", "title", "author", "updatedAt") VALUES ('${BOOK}', 'ville-cruelle', 'Ville cruelle', 'Eza Boto', now())`,
    );
    await db.query(
      `INSERT INTO "BookEdition" ("id", "bookId", "updatedAt") VALUES ('${EDITION}', '${BOOK}', now())`,
    );
    await db.query(
      `INSERT INTO "Listing" ("id", "bookId", "editionId", "storeId", "priceXaf", "condition", "quantity", "photoUrl", "updatedAt")
       VALUES ('${LISTING}', '${BOOK}', '${EDITION}', '${STORE}', 2500, 'GOOD', 1, '${urlOf(0)}', now())`,
    );
    for (const [position, upload] of UPLOADS.entries()) {
      await db.query(
        `INSERT INTO "PhotoUpload" ("id", "storeId", "publicId") VALUES ($1, '${STORE}', $2)`,
        [upload, `listings/photo-${position}`],
      );
      await db.query(
        `INSERT INTO "ListingPhoto" ("id", "listingId", "uploadId", "position", "url") VALUES (gen_random_uuid(), '${LISTING}', $1, $2, $3)`,
        [upload, position, urlOf(position)],
      );
    }
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('existing photos get no main one; one main per copy; the rollback puts photoUrl back to the first photo; it applies again', async () => {
    await db.query(migrationSql(MIGRATION));
    // Copies from before: no choice, their first photo stays their main one.
    expect(
      (
        await db.query(
          `SELECT count(*)::int AS n FROM "ListingPhoto" WHERE "isMain"`,
        )
      ).rows[0].n,
    ).toBe(0);
    expect((await db.query(`SELECT "photoUrl" FROM "Listing"`)).rows).toEqual([
      { photoUrl: urlOf(0) },
    ]);
    // One main photo per copy.
    await db.query(
      `UPDATE "ListingPhoto" SET "isMain" = true WHERE "uploadId" = '${UPLOADS[1]}'`,
    );
    await expect(
      db.query(
        `UPDATE "ListingPhoto" SET "isMain" = true WHERE "uploadId" = '${UPLOADS[2]}'`,
      ),
    ).rejects.toThrow(/ListingPhoto_one_main/);
    await db.query(`UPDATE "Listing" SET "photoUrl" = '${urlOf(1)}'`);

    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES
        (gen_random_uuid()::text, 'stub', now(), $1, 1), (gen_random_uuid()::text, 'stub', now(), $2, 1)`,
      [MIGRATION, before[before.length - 1]],
    );
    await db.query('BEGIN');
    await db.query(
      readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8'),
    );
    await db.query('COMMIT');
    expect(
      (await db.query(`SELECT "migration_name" FROM "_prisma_migrations"`))
        .rows,
    ).toEqual([{ migration_name: before[before.length - 1] }]);
    // The choice is forgotten: the card shows the first photo again, as before the story.
    expect((await db.query(`SELECT "photoUrl" FROM "Listing"`)).rows).toEqual([
      { photoUrl: urlOf(0) },
    ]);
    expect(
      (
        await db.query(
          `SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'ListingPhoto' AND column_name = 'isMain'`,
        )
      ).rows[0].n,
    ).toBe(0);
    expect(
      (
        await db.query(
          `SELECT count(*)::int AS n FROM pg_indexes WHERE indexname = 'ListingPhoto_one_main'`,
        )
      ).rows[0].n,
    ).toBe(0);

    // And the migration applies again.
    await db.query(migrationSql(MIGRATION));
    expect(
      (
        await db.query(
          `SELECT count(*)::int AS n FROM pg_indexes WHERE indexname = 'ListingPhoto_one_main'`,
        )
      ).rows[0].n,
    ).toBe(1);
  });

  // Review round 1 (P1): the partial index lives in the migration AND in schema.prisma; without the
  // schema line, the next `prisma migrate dev` would generate `DROP INDEX "ListingPhoto_one_main"`.
  it('schema.prisma declares ListingPhoto_one_main, so a generated migration keeps it', () => {
    const schema = readFileSync(`${PRISMA_DIR}schema.prisma`, 'utf8');
    const model = schema.slice(schema.indexOf('model ListingPhoto {'));
    const body = model.slice(0, model.indexOf('\n}'));
    expect(body).toMatch(
      /@@unique\(\[listingId\], map: "ListingPhoto_one_main", where: raw\("\\"isMain\\""\)\)/,
    );
    expect(migrationSql(MIGRATION)).toMatch(
      /CREATE UNIQUE INDEX "ListingPhoto_one_main" ON "ListingPhoto"\s*\("listingId"\)\s*WHERE "isMain"/,
    );
  });
});
