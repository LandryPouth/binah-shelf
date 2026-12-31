import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migrations 20261231140000_payout_number and 20261231140100_payout_number_notification (story
 * 08-05): a new table, two enums, `PhoneVerification.context` and a notification kind. Their
 * rollbacks, one `DO` block each run as a plain script, keep the account's own phone codes, drop the
 * payout codes and the rest, and the migrations apply again. On a scratch database of its own
 * (`<test db>_payout_migration_test`), built by replaying every migration before them.
 */
const TABLE = '20261231140000_payout_number';
const KIND = '20261231140100_payout_number_notification';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) => readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
const rollbackSql = (name: string) => readFileSync(`${PRISMA_DIR}rollbacks/${name}.down.sql`, 'utf8');
const before = readdirSync(`${PRISMA_DIR}migrations`, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name < TABLE)
  .map((entry) => entry.name)
  .sort();

const PRISMA_MIGRATIONS_TABLE = `CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
  "id" VARCHAR(36) PRIMARY KEY, "checksum" VARCHAR(64) NOT NULL, "finished_at" TIMESTAMPTZ,
  "migration_name" VARCHAR(255) NOT NULL, "logs" TEXT, "rolled_back_at" TIMESTAMPTZ,
  "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(), "applied_steps_count" INTEGER NOT NULL DEFAULT 0)`;

function scratchUrl(): { url: string; admin: string; name: string } {
  const url = new URL(testDatabaseUrl());
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_payout_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000000851';
const STORE = '00000000-0000-4000-8000-000000000852';

describe(`migrations ${TABLE} and ${KIND}`, () => {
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

  const apply = async () => {
    for (const name of [TABLE, KIND]) await db.query(migrationSql(name));
  };
  const record = async (name: string) =>
    db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES (gen_random_uuid()::text, 'stub', now(), $1, 1)`, [name]);
  const exists = async () =>
    (
      await db.query(
        `SELECT to_regclass('public."PayoutNumber"') IS NOT NULL AS "table", (SELECT count(*)::int FROM information_schema.columns WHERE "table_name" = 'PhoneVerification' AND "column_name" = 'context') AS "context", (SELECT count(*)::int FROM pg_type WHERE "typname" IN ('PayoutNumberStatus', 'PayoutNumberReview')) AS "types"`,
      )
    ).rows[0];
  const code = (context: string | null) =>
    db.query(`INSERT INTO "PhoneVerification" ("id", "userId", "phoneE164", "codeHash", "expiresAt", "context") VALUES (gen_random_uuid(), $1, '+237677000008', repeat('a', 64), now(), $2)`, [USER, context]);
  const row = (status: string, extra: Record<string, string> = {}) => {
    const columns = Object.keys(extra).map((name) => `, "${name}"`).join('');
    const values = Object.values(extra).map((value) => `, ${value}`).join('');
    return db.query(`INSERT INTO "PayoutNumber" ("id", "storeId", "operator", "msisdn", "status", "updatedAt"${columns}) VALUES (gen_random_uuid(), '${STORE}', 'MTN', '677000008', '${status}', now()${values})`);
  };
  const VERIFIED = { codeVerifiedAt: 'now()', holderCheckedAt: 'now()', confirmedByShopAt: 'now()', confirmedAt: 'now()' };

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${USER}', 'Aïcha', 'aicha@example.test', now())`);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`);
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('the database refuses an unverified payable number, a second active one and a change within 72 h', async () => {
    await apply();
    await expect(row('ACTIVE', { activeFrom: 'now()' })).rejects.toThrow('PayoutNumber_payable_only_verified');
    await expect(row('ACTIVE', { ...VERIFIED, confirmedByShopAt: 'NULL', activeFrom: 'now()' })).rejects.toThrow('PayoutNumber_confirmed_by_someone');
    await expect(row('SCHEDULED', { ...VERIFIED, change: 'true', activeFrom: `now() + interval '71 hours'` })).rejects.toThrow('PayoutNumber_change_protected');
    await row('ACTIVE', { ...VERIFIED, activeFrom: 'now()' });
    await expect(row('ACTIVE', { ...VERIFIED, change: 'true', activeFrom: `now() + interval '72 hours'` })).rejects.toThrow('PayoutNumber_one_active');
  });

  it('the rollbacks, run as plain scripts, keep the account’s phone codes only; the migrations apply again', async () => {
    await code(null);
    await code('payout:some-row');
    await db.query(`INSERT INTO "Notification" ("id", "userId", "kind", "refType", "refId") VALUES (gen_random_uuid(), $1, 'PAYOUT_NUMBER_CHANGING', 'PayoutNumber', gen_random_uuid())`, [USER]);
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await record(TABLE);
    await record(KIND);

    await db.query(rollbackSql(KIND));
    await db.query(rollbackSql(TABLE));
    expect(await exists()).toEqual({ table: false, context: 0, types: 0 });
    expect((await db.query(`SELECT count(*)::int AS n FROM "PhoneVerification"`)).rows[0].n).toBe(1);
    expect((await db.query(`SELECT count(*)::int AS n FROM "Notification"`)).rows[0].n).toBe(0);
    expect((await db.query(`SELECT count(*)::int AS n FROM "_prisma_migrations"`)).rows[0].n).toBe(0);

    await apply();
    expect(await exists()).toEqual({ table: true, context: 1, types: 2 });
  });
});
