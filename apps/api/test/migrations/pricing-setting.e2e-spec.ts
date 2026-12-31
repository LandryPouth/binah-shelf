import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261231210000_pricing_setting (story 08-12): the rates the owner sets, one row per
 * change. The bounds and steps of the three rates and of the reason are CHECKs, and the rollback
 * drops the table. On a scratch database of its own (`<test db>_pricing_setting_migration_test`),
 * built by replaying every migration before it.
 */
const MIGRATION = '20261231210000_pricing_setting';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) => readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
const rollbackSql = readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8');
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_pricing_setting_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

type Row = { position: number; commission: number; provider: number; share: number; reason: string };
const GOOD: Row = { position: 1, commission: 800, provider: 300, share: 5000, reason: 'tarif pilote' };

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

  const insert = (row: Partial<Row> = {}) => {
    const { position, commission, provider, share, reason } = { ...GOOD, ...row };
    return db.query(
      `INSERT INTO "PricingSetting" ("id", "position", "commissionRateBps", "providerFeeBps", "buyerShareBps", "reason", "createdById") VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, gen_random_uuid())`,
      [position, commission, provider, share, reason],
    );
  };
  const count = async () => (await db.query(`SELECT count(*)::int AS n FROM "PricingSetting"`)).rows[0].n as number;

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(migrationSql(MIGRATION));
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('seeds nothing, and takes the bounds themselves', async () => {
    expect(await count()).toBe(0);
    await insert({ position: 1, commission: 0, provider: 0, share: 0, reason: 'x'.repeat(10) });
    await insert({ position: 2, commission: 3000, provider: 1500, share: 10_000, reason: 'é'.repeat(300) });
    expect(await count()).toBe(2);
  });

  it.each<[string, Partial<Row>, string]>([
    ['a commission of 30.5 %', { commission: 3050 }, 'PricingSetting_commissionRateBps_check'],
    ['a commission of 7.3 %', { commission: 730 }, 'PricingSetting_commissionRateBps_check'],
    ['a negative commission', { commission: -50 }, 'PricingSetting_commissionRateBps_check'],
    ['a provider’s fee of 15.1 %', { provider: 1510 }, 'PricingSetting_providerFeeBps_check'],
    ['a provider’s fee of 2.55 %', { provider: 255 }, 'PricingSetting_providerFeeBps_check'],
    ['a negative provider’s fee', { provider: -10 }, 'PricingSetting_providerFeeBps_check'],
    ['a share of 52 %', { share: 5200 }, 'PricingSetting_buyerShareBps_check'],
    ['a share above 100 %', { share: 10_500 }, 'PricingSetting_buyerShareBps_check'],
    ['a negative share', { share: -500 }, 'PricingSetting_buyerShareBps_check'],
    ['a reason of 9 characters', { reason: 'x'.repeat(9) }, 'PricingSetting_reason_check'],
    ['a reason of 301 characters', { reason: 'x'.repeat(301) }, 'PricingSetting_reason_check'],
    ['a position of 0', { position: 0 }, 'PricingSetting_position_check'],
    ['a position already used', { position: 1 }, 'PricingSetting_position_key'],
  ])('refuses %s written directly', async (_, row, constraint) => {
    await expect(insert({ position: 9, ...row })).rejects.toThrow(new RegExp(constraint));
    expect(await count()).toBe(2);
  });

  it('rolls back: the table is gone, the migration forgotten, and it applies again', async () => {
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES (gen_random_uuid()::text, 'stub', now(), $1, 1)`, [MIGRATION]);
    await db.query(`BEGIN; ${rollbackSql}; COMMIT;`);
    expect((await db.query(`SELECT to_regclass('"PricingSetting"') AS t`)).rows[0].t).toBeNull();
    expect((await db.query(`SELECT count(*)::int AS n FROM "_prisma_migrations"`)).rows[0].n).toBe(0);
    await db.query(migrationSql(MIGRATION));
    expect(await count()).toBe(0);
  });
});
