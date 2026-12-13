import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261212220000_translation_guardrails (story 12-05): the register of billed
 * characters and the owner's switch, seeded off. Its CHECKs hold (no negative count, no more
 * failures than calls, an author key that is a shop or `unknown`, a single switch row); the
 * rollback drops both tables, leaves the app's tables as they were, and the migration applies
 * again. On a scratch database of its own, built by replaying every migration before it.
 */
const MIGRATION = '20261212220000_translation_guardrails';
const SWITCH_ID = 'c0ffee00-1205-4000-8000-000000000001';
const SHOP = 'store:5f0c6a3e-0000-4000-8000-000000000001';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_translation_migration_test`;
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

  const tables = async () =>
    (await db.query(`SELECT relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND relname <> '_prisma_migrations' ORDER BY 1`)).rows.map(
      (r: { relname: string }) => r.relname,
    );
  const usage = (author: string, billed: number, calls: number, failures: number) =>
    db.query(`INSERT INTO "TranslationUsage" ("day", "authorKey", "provider", "billedCharacters", "calls", "failures") VALUES (CURRENT_DATE, $1, 'deepl', $2, $3, $4)`, [author, billed, calls, failures]);
  /** The constraint a statement broke, or null when it passed. */
  const broken = (run: Promise<unknown>) => run.then(() => null, (error: { constraint?: string }) => error.constraint ?? 'error');

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('the switch starts off, the CHECKs hold; the rollback drops both tables and the migration applies again', async () => {
    const tablesBefore = await tables();
    await db.query(migrationSql(MIGRATION));
    expect((await db.query(`SELECT "id", "enabled", "changedAt", "changedById" FROM "TranslationSwitch"`)).rows).toEqual([{ id: SWITCH_ID, enabled: false, changedAt: null, changedById: null }]);

    expect(await broken(usage(SHOP, 120, 1, 0))).toBeNull();
    expect(await broken(usage('unknown', 0, 1, 1))).toBeNull();
    expect(await broken(usage(SHOP, 1, 1, 0))).toBe('TranslationUsage_pkey');
    expect(await broken(usage('store:5f0c6a3e-0000-4000-8000-000000000002', -1, 1, 0))).toBe('TranslationUsage_counts_non_negative');
    expect(await broken(usage('store:5f0c6a3e-0000-4000-8000-000000000003', 0, 1, 2))).toBe('TranslationUsage_counts_non_negative');
    expect(await broken(usage('Bon état général, annoté', 10, 1, 0))).toBe('TranslationUsage_author_key');
    expect(await broken(db.query(`INSERT INTO "TranslationSwitch" ("id", "enabled") VALUES (gen_random_uuid(), true)`))).toBe('TranslationSwitch_single_row');

    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES
        (gen_random_uuid()::text, 'stub', now(), $1, 1), (gen_random_uuid()::text, 'stub', now(), $2, 1)`,
      [MIGRATION, before[before.length - 1]],
    );
    await db.query('BEGIN');
    await db.query(readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8'));
    await db.query('COMMIT');
    expect(await tables()).toEqual(tablesBefore);
    expect((await db.query(`SELECT "migration_name" FROM "_prisma_migrations"`)).rows).toEqual([{ migration_name: before[before.length - 1] }]);

    await db.query(migrationSql(MIGRATION));
    expect((await db.query(`SELECT "enabled" FROM "TranslationSwitch"`)).rows).toEqual([{ enabled: false }]);
  });
});
