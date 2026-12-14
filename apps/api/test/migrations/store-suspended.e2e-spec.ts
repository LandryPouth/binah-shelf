import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migrations 20261214120000_store_suspended and 20261214120100_store_suspended_phone (story 10-03):
 * the SUSPENDED status, its date (set exactly when suspended), and a number still held by a
 * suspended shop; then their rollbacks, newest first: a suspended shop goes back to APPROVED, the
 * value, the column and the wider index go, and both migrations apply again. On a scratch database
 * of its own (`<test db>_suspended_migration_test`), built by replaying every migration before them.
 */
const MIGRATION = '20261214120000_store_suspended';
const PHONE = '20261214120100_store_suspended_phone';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) => readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
const rollbackSql = (name: string) => readFileSync(`${PRISMA_DIR}rollbacks/${name}.down.sql`, 'utf8');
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_suspended_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const SHOP = '00000000-0000-4000-8000-000000001031';
const OTHER = '00000000-0000-4000-8000-000000001032';
const NUMBER = '+237690001031';

describe(`migrations ${MIGRATION} and ${PHONE}`, () => {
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

  const insertShop = (id: string, slug: string) =>
    db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "phone", "updatedAt") VALUES ($1, $2, $2, 'Bastos', $3, now())`, [id, slug, NUMBER]);
  const statuses = async () => (await db.query(`SELECT "status"::text AS status FROM "Store" ORDER BY "id"`)).rows.map((r: { status: string }) => r.status);
  const enumValues = async () =>
    (await db.query(`SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'StoreStatus' ORDER BY e.enumsortorder`)).rows.map(
      (r: { enumlabel: string }) => r.enumlabel,
    );

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await insertShop(SHOP, 'page-237');
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('a suspended shop is dated and keeps its number; the rollbacks reverse it, and the migrations apply again', async () => {
    await db.query(migrationSql(MIGRATION));
    await db.query(migrationSql(PHONE));
    expect(await enumValues()).toEqual(['DRAFT', 'PENDING', 'APPROVED', 'REFUSED', 'CHANGES_REQUESTED', 'SUSPENDED']);

    // Dated exactly when suspended.
    await expect(db.query(`UPDATE "Store" SET "status" = 'SUSPENDED' WHERE "id" = $1`, [SHOP])).rejects.toThrow(/Store_suspended_dated/);
    await expect(db.query(`UPDATE "Store" SET "suspendedAt" = now() WHERE "id" = $1`, [SHOP])).rejects.toThrow(/Store_suspended_dated/);
    await db.query(`UPDATE "Store" SET "status" = 'SUSPENDED', "suspendedAt" = now() WHERE "id" = $1`, [SHOP]);

    // Its number is still held: no other approved shop takes it.
    await expect(insertShop(OTHER, 'copie')).rejects.toThrow(/Store_phone_approved_key/);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "phone", "status", "updatedAt") VALUES ($1, 'copie', 'copie', 'Bastos', $2, 'PENDING', now())`, [OTHER, NUMBER]);

    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES
        (gen_random_uuid()::text, 'stub', now(), $1, 1), (gen_random_uuid()::text, 'stub', now(), $2, 1), (gen_random_uuid()::text, 'stub', now(), $3, 1)`,
      [before[before.length - 1], MIGRATION, PHONE],
    );
    for (const name of [PHONE, MIGRATION]) {
      await db.query('BEGIN');
      await db.query(rollbackSql(name));
      await db.query('COMMIT');
    }
    expect((await db.query(`SELECT "migration_name" FROM "_prisma_migrations"`)).rows).toEqual([{ migration_name: before[before.length - 1] }]);
    expect(await enumValues()).toEqual(['DRAFT', 'PENDING', 'APPROVED', 'REFUSED', 'CHANGES_REQUESTED']);
    expect(await statuses()).toEqual(['APPROVED', 'PENDING']);
    expect((await db.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE column_name = 'suspendedAt'`)).rows[0].n).toBe(0);
    expect((await db.query(`SELECT indexdef FROM pg_indexes WHERE indexname = 'Store_phone_approved_key'`)).rows[0].indexdef).toMatch(/WHERE \(status = 'APPROVED'::"StoreStatus"\)$/);
    expect((await db.query(`SELECT count(*)::int AS n FROM pg_constraint WHERE conname = 'Store_owned_approved_reviewed'`)).rows[0].n).toBe(1);
    expect((await db.query(`SELECT count(*)::int AS n FROM pg_indexes WHERE indexname = 'Store_status_submittedAt_idx'`)).rows[0].n).toBe(1);
    expect((await db.query(`SELECT column_default FROM information_schema.columns WHERE table_name = 'Store' AND column_name = 'status'`)).rows[0].column_default).toMatch(/APPROVED/);

    // And they apply again.
    await db.query(migrationSql(MIGRATION));
    await db.query(migrationSql(PHONE));
    await db.query(`UPDATE "Store" SET "status" = 'SUSPENDED', "suspendedAt" = now() WHERE "id" = $1`, [SHOP]);
    expect(await statuses()).toEqual(['SUSPENDED', 'PENDING']);
  });

  it('schema.prisma declares the wider index, so Prisma never drifts from the migration', () => {
    const schema = readFileSync(`${PRISMA_DIR}schema.prisma`, 'utf8');
    expect(schema).toContain(`map: "Store_phone_approved_key", where: raw("status = ANY (ARRAY['APPROVED'::\\"StoreStatus\\", 'SUSPENDED'::\\"StoreStatus\\"])")`);
    expect(schema).toMatch(/suspendedAt\s+DateTime\?/);
  });
});
