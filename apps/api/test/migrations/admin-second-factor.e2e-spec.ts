import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261214150100_admin_second_factor (story 10-07): sessions start without a second
 * factor, an account holds one sealed secret (12-byte IV) and single-use recovery codes, both
 * gone with the account. Then its rollback, in one transaction: tables and column dropped,
 * sessions intact, and the migration applies again. On a scratch database of its own, built by
 * replaying every migration before it.
 */
const MIGRATION = '20261214150100_admin_second_factor';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_second_factor_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000001001';
const OTHER = '00000000-0000-4000-8000-000000001002';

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

  const sessions = async () => (await db.query(`SELECT "id", "userId", "revokedAt" FROM "Session" ORDER BY "id"`)).rows;
  const tables = async () =>
    (await db.query(`SELECT table_name FROM information_schema.tables WHERE table_name IN ('SecondFactor', 'RecoveryCode') ORDER BY table_name`)).rows.map(
      (row) => row.table_name,
    );
  const sessionColumn = async () =>
    (await db.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'Session' AND column_name = 'secondFactorAt'`)).rowCount;

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(
      `INSERT INTO "User" ("id", "name", "email", "role", "updatedAt") VALUES ('${USER}', 'Aïcha', 'aicha@example.test', 'ADMIN', now()), ('${OTHER}', 'Paul', 'paul@example.test', 'READER', now())`,
    );
    await db.query(
      `INSERT INTO "Session" ("id", "userId", "expiresAt") VALUES ('s-admin', '${USER}', now() + interval '1 day'), ('s-reader', '${OTHER}', now() + interval '1 day')`,
    );
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('sessions start without the factor; one sealed secret per account; codes unique and gone with the account; rollback and re-apply', async () => {
    const sessionsBefore = await sessions();
    await db.query(migrationSql(MIGRATION));

    expect(await tables()).toEqual(['RecoveryCode', 'SecondFactor']);
    expect((await db.query(`SELECT "id", "secondFactorAt" FROM "Session" ORDER BY "id"`)).rows).toEqual([
      { id: 's-admin', secondFactorAt: null },
      { id: 's-reader', secondFactorAt: null },
    ]);
    const factor = `INSERT INTO "SecondFactor" ("userId", "secretCiphertext", "secretIv") VALUES ($1, $2, $3)`;
    await expect(db.query(factor, [USER, Buffer.alloc(36), Buffer.alloc(8)])).rejects.toThrow(/SecondFactor_iv_length/);
    await db.query(factor, [USER, Buffer.alloc(36), Buffer.alloc(12)]);
    await expect(db.query(factor, [USER, Buffer.alloc(36), Buffer.alloc(12)])).rejects.toThrow(/SecondFactor_pkey/);
    const code = `INSERT INTO "RecoveryCode" ("id", "userId", "codeHash") VALUES (gen_random_uuid(), $1, $2)`;
    await db.query(code, [USER, 'hash-1']);
    await db.query(code, [USER, 'hash-2']);
    await expect(db.query(code, [OTHER, 'hash-1'])).rejects.toThrow(/RecoveryCode_codeHash_key/);
    await db.query(`DELETE FROM "Session" WHERE "userId" = '${OTHER}'`);
    await db.query(`DELETE FROM "User" WHERE "id" = '${OTHER}'`);
    // The account's factor and codes go with it.
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${OTHER}', 'Paul', 'paul@example.test', now())`);
    await db.query(factor, [OTHER, Buffer.alloc(36), Buffer.alloc(12)]);
    await db.query(code, [OTHER, 'hash-3']);
    await db.query(`DELETE FROM "User" WHERE "id" = '${OTHER}'`);
    expect((await db.query(`SELECT "userId" FROM "SecondFactor"`)).rows).toEqual([{ userId: USER }]);
    expect((await db.query(`SELECT "codeHash" FROM "RecoveryCode" ORDER BY "codeHash"`)).rows).toEqual([{ codeHash: 'hash-1' }, { codeHash: 'hash-2' }]);

    // Idempotent (renamed after review 5): a second run changes nothing and keeps the rows.
    await db.query(migrationSql(MIGRATION));
    expect((await db.query(`SELECT "userId" FROM "SecondFactor"`)).rows).toEqual([{ userId: USER }]);
    expect((await db.query(`SELECT "codeHash" FROM "RecoveryCode" ORDER BY "codeHash"`)).rows).toEqual([{ codeHash: 'hash-1' }, { codeHash: 'hash-2' }]);
    expect(
      (await db.query(`SELECT conname FROM pg_constraint WHERE conname IN ('SecondFactor_userId_fkey', 'RecoveryCode_userId_fkey') ORDER BY conname`)).rows,
    ).toEqual([{ conname: 'RecoveryCode_userId_fkey' }, { conname: 'SecondFactor_userId_fkey' }]);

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
    expect(await tables()).toEqual([]);
    expect(await sessionColumn()).toBe(0);
    expect(await sessions()).toEqual(sessionsBefore.filter((row) => row.userId === USER));

    // And the migration applies again.
    await db.query(migrationSql(MIGRATION));
    expect(await tables()).toEqual(['RecoveryCode', 'SecondFactor']);
    expect(await sessionColumn()).toBe(1);
  });
});
