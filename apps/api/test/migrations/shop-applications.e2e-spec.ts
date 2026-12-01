import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261201181000_shop_applications (story 03-01) on the shops that existed before
 * it, then its rollback: on a scratch database of its own (`<test db>_shops_migration_test`,
 * created and dropped here), built by replaying every migration before it.
 */
const MIGRATION = '20261201181000_shop_applications';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_shops_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const SHOP_1 = '00000000-0000-4000-8000-000000000001';
const USER = '00000000-0000-4000-8000-000000000031';
const ADMIN = '00000000-0000-4000-8000-000000000032';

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
    // The shops of epic 06 (seed, dev data), one with a copy; two accounts.
    await db.query(`
      INSERT INTO "Store" ("id", "slug", "name", "district", "city", "updatedAt") VALUES
        ('${SHOP_1}', 'page-237', 'Page 237', 'Bastos', 'YAOUNDE', now()),
        ('00000000-0000-4000-8000-000000000002', 'feuillets', 'Feuillets', 'Akwa', 'DOUALA', now());
      INSERT INTO "Book" ("id", "slug", "title", "author", "updatedAt") VALUES
        ('00000000-0000-4000-8000-000000000011', 'ville-cruelle', 'Ville cruelle', 'Eza Boto', now());
      INSERT INTO "Listing" ("id", "bookId", "storeId", "priceXaf", "condition", "quantity", "updatedAt") VALUES
        ('00000000-0000-4000-8000-000000000021', '00000000-0000-4000-8000-000000000011', '${SHOP_1}', 2500, 'GOOD', 1, now());
      INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES
        ('${USER}', 'Libraire', 'libraire@example.com', now()),
        ('${ADMIN}', 'Admin', 'admin@example.com', now());
    `);
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('existing shops become APPROVED with no owner; the rules hold; the rollback keeps approved shops', async () => {
    await db.query(migrationSql(MIGRATION));

    const shops = await db.query(
      `SELECT "slug", "status"::text, "ownerId", "specialities"::text[] FROM "Store" ORDER BY "slug"`,
    );
    expect(shops.rows).toEqual([
      {
        slug: 'feuillets',
        status: 'APPROVED',
        ownerId: null,
        specialities: [],
      },
      { slug: 'page-237', status: 'APPROVED', ownerId: null, specialities: [] },
    ]);

    // An application: owned, PENDING. Owned and APPROVED needs a reviewer and a date.
    const application = `INSERT INTO "Store" ("id", "slug", "name", "district", "ownerId", "status", "updatedAt")
      VALUES ('00000000-0000-4000-8000-000000000003', 'page-neuve', 'Page Neuve', 'Bastos', '${USER}', $1::"StoreStatus", now())`;
    await expect(db.query(application, ['APPROVED'])).rejects.toThrow(
      /Store_owned_approved_reviewed/,
    );
    await db.query(application, ['PENDING']);
    // One shop per account.
    await expect(
      db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "ownerId", "status", "updatedAt")
        VALUES ('00000000-0000-4000-8000-000000000004', 'deuxieme', 'Deuxième', 'Bastos', '${USER}', 'PENDING', now())`),
    ).rejects.toThrow(/Store_ownerId_key/);
    // The profile's bounds.
    await expect(
      db.query(
        `UPDATE "Store" SET "tagline" = repeat('a', 121) WHERE "slug" = 'page-neuve'`,
      ),
    ).rejects.toThrow(/Store_tagline_length/);
    await expect(
      db.query(
        `UPDATE "Store" SET "phone" = '699000000' WHERE "slug" = 'page-neuve'`,
      ),
    ).rejects.toThrow(/Store_phone_e164/);
    await db.query(
      `UPDATE "Store" SET "phone" = '+237699000000', "specialities" = '{JEUNESSE,OCCASION}' WHERE "slug" = 'page-neuve'`,
    );
    // Approved with its review: accepted. A journal line has a stable code.
    await db.query(
      `UPDATE "Store" SET "status" = 'APPROVED', "reviewedAt" = now(), "reviewedById" = '${ADMIN}' WHERE "slug" = 'page-neuve'`,
    );
    // The reviewer cannot be deleted from under the review (RESTRICT, never SET NULL), nor the owner.
    await expect(
      db.query(`DELETE FROM "User" WHERE "id" = '${ADMIN}'`),
    ).rejects.toThrow(/Store_reviewedById_fkey/);
    await expect(
      db.query(`DELETE FROM "User" WHERE "id" = '${USER}'`),
    ).rejects.toThrow(/Store_ownerId_fkey/);
    await expect(
      db.query(
        `INSERT INTO "AuditEntry" ("id", "actorId", "action", "subjectType", "subjectId") VALUES (gen_random_uuid(), '${ADMIN}', 'shop approved', 'Store', '${SHOP_1}')`,
      ),
    ).rejects.toThrow(/AuditEntry_action_code/);
    // A pending application that the rollback drops.
    await db.query(
      `INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('00000000-0000-4000-8000-000000000033', 'Autre', 'autre@example.com', now())`,
    );
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "ownerId", "status", "updatedAt")
      VALUES ('00000000-0000-4000-8000-000000000005', 'en-attente', 'En attente', 'Essos', '00000000-0000-4000-8000-000000000033', 'PENDING', now())`);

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
    const left = await db.query(`SELECT "slug" FROM "Store" ORDER BY "slug"`);
    expect(left.rows.map((r: { slug: string }) => r.slug)).toEqual([
      'feuillets',
      'page-237',
      'page-neuve',
    ]);
    expect(
      (await db.query(`SELECT count(*)::int AS n FROM "Listing"`)).rows[0].n,
    ).toBe(1);
    const columns = await db.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'Store' AND column_name IN ('status', 'ownerId', 'phone')`,
    );
    expect(columns.rows).toEqual([]);
    expect(
      (await db.query(`SELECT to_regclass('"AuditEntry"') AS t`)).rows[0].t,
    ).toBeNull();

    // And the migration applies again on the rolled-back database.
    await db.query(migrationSql(MIGRATION));
    expect(
      (await db.query(`SELECT DISTINCT "status"::text FROM "Store"`)).rows,
    ).toEqual([{ status: 'APPROVED' }]);
  });
});
