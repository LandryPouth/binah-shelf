import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261214235500_cover_candidates (story 15-08): `CoverCandidate`, the covers fetched in
 * the background. Its CHECKs refuse an ISBN-10, a third attempt, an image under 1 KB, an unknown
 * type, a FOUND row without its image or facts, an image held by any other status. It runs twice
 * as a no-op. Then its rollback: dropped, the catalogue's covers untouched, and the migration
 * applies again. On a scratch database of its own (`<test db>_cover_candidates_migration_test`),
 * built by replaying every migration before it.
 */
const MIGRATION = '20261214235500_cover_candidates';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_cover_candidates_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const ISBN = '9781544512273';
const KB = "decode(repeat('ff', 1024), 'hex')";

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

  async function refused(sql: string, constraint: string): Promise<void> {
    await db.query('SAVEPOINT s');
    await expect(db.query(sql)).rejects.toThrow(constraint);
    await db.query('ROLLBACK TO SAVEPOINT s');
  }

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "EditionCover" ("isbn", "status", "checkedAt", "updatedAt") VALUES ('${ISBN}', 'NONE', now(), now())`);
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('creates CoverCandidate with its CHECKs, runs again as a no-op; the rollback drops it, the catalogue untouched, and it applies again', async () => {
    await db.query(migrationSql(MIGRATION));
    await db.query(migrationSql(MIGRATION));
    const insert = (values: string) =>
      `INSERT INTO "CoverCandidate" ("isbn", "status", "attempts", "sourceId", "bytes", "type", "width", "height", "fetchedAt", "bytesDroppedAt") VALUES (${values})`;

    await db.query('BEGIN');
    await refused(insert(`'1544512272', 'QUEUED', 0, NULL, NULL, NULL, NULL, NULL, NULL, NULL`), 'CoverCandidate_isbn_13');
    await refused(insert(`'${ISBN}', 'QUEUED', 3, NULL, NULL, NULL, NULL, NULL, NULL, NULL`), 'CoverCandidate_attempts_range');
    await refused(insert(`'${ISBN}', 'FOUND', 1, '42', decode('ff', 'hex'), 'jpeg', 600, 900, now(), NULL`), 'CoverCandidate_bytes_size');
    await refused(insert(`'${ISBN}', 'FOUND', 1, '42', ${KB}, 'gif', 600, 900, now(), NULL`), 'CoverCandidate_type_known');
    await refused(insert(`'${ISBN}', 'FOUND', 1, '42', ${KB}, 'jpeg', 0, 900, now(), NULL`), 'CoverCandidate_size_positive');
    await refused(insert(`'${ISBN}', 'FOUND', 1, NULL, ${KB}, 'jpeg', 600, 900, now(), NULL`), 'CoverCandidate_found_complete');
    await refused(insert(`'${ISBN}', 'FOUND', 1, '42', NULL, NULL, NULL, NULL, now(), NULL`), 'CoverCandidate_found_complete');
    await refused(insert(`'${ISBN}', 'FOUND', 1, '42', ${KB}, 'jpeg', 600, 900, now(), now()`), 'CoverCandidate_found_complete');
    await refused(insert(`'${ISBN}', 'NONE', 1, NULL, ${KB}, 'jpeg', 600, 900, NULL, NULL`), 'CoverCandidate_found_complete');
    await db.query(insert(`'${ISBN}', 'FOUND', 1, '42', ${KB}, 'jpeg', 600, 900, now(), NULL`));
    // Its bytes dropped (7 days, or promoted): FOUND without them.
    await db.query(`UPDATE "CoverCandidate" SET "bytes" = NULL, "bytesDroppedAt" = now() WHERE "isbn" = '${ISBN}'`);
    await db.query(insert(`'9782266261548', 'QUEUED', 0, NULL, NULL, NULL, NULL, NULL, NULL, NULL`));
    await db.query('COMMIT');
    expect((await db.query(`SELECT "status", "attempts", "claimedAt" FROM "CoverCandidate" WHERE "isbn" = '9782266261548'`)).rows).toEqual([{ status: 'QUEUED', attempts: 0, claimedAt: null }]);
    expect((await db.query(`SELECT indexname FROM pg_indexes WHERE tablename = 'CoverCandidate' ORDER BY indexname`)).rows.map((r) => r.indexname)).toEqual([
      'CoverCandidate_pkey',
      'CoverCandidate_status_nextAttemptAt_idx',
    ]);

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
    expect((await db.query(`SELECT to_regclass('"CoverCandidate"') AS t, to_regtype('"CoverFetchStatus"') AS e`)).rows).toEqual([{ t: null, e: null }]);
    expect((await db.query(`SELECT "isbn", "status" FROM "EditionCover"`)).rows).toEqual([{ isbn: ISBN, status: 'NONE' }]);
    await db.query(migrationSql(MIGRATION));
  });
});
