import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261213200000_reader_requests (story 11-04): each rule the database keeps refuses a
 * row that breaks it, whatever the writer; then its rollback, in one transaction, drops what it
 * added and forgets the migration, which applies again. On a scratch database of its own, built by
 * replaying every migration before it.
 */
const MIGRATION = '20261213200000_reader_requests';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_reader_requests_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000001141';
const OTHER = '00000000-0000-4000-8000-000000001142';
const REQUEST = '00000000-0000-4000-8000-000000001143';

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

  /** The constraint a statement broke, or null when the row went in (rolled back either way). */
  async function refusedBy(sql: string): Promise<string | null> {
    await db.query('BEGIN');
    try {
      await db.query(sql);
      return null;
    } catch (error) {
      return (error as { constraint?: string }).constraint ?? String(error);
    } finally {
      await db.query('ROLLBACK');
    }
  }

  const columns = async () =>
    (await db.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'BookRequest' AND column_name IN ('author', 'supportCount', 'hiddenAt') ORDER BY column_name`)).rows.map(
      (row) => row.column_name,
    );

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(migrationSql(MIGRATION));
    await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "migration_name", "finished_at", "applied_steps_count") VALUES (gen_random_uuid(), 'x', '${MIGRATION}', now(), 1)`);
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${USER}', 'Aïcha', 'aicha@example.test', now()), ('${OTHER}', 'Paul', 'paul@example.test', now())`);
    await db.query(`INSERT INTO "BookRequest" ("id", "userId", "title", "city", "expiresAt") VALUES ('${REQUEST}', '${USER}', 'Le Monde s’effondre', 'YAOUNDE', now() + interval '60 days')`);
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('each CHECK refuses the row that breaks it, and lets the right one through', async () => {
    const request = (columns: string, values: string, status = 'OPEN') =>
      `INSERT INTO "BookRequest" ("id", "userId", "title", "city", "expiresAt", "status"${columns}) VALUES (gen_random_uuid(), '${USER}', 'Ville cruelle', 'YAOUNDE', now() + interval '1 day', '${status}'${values})`;
    expect(await refusedBy(request(`, "author"`, `, ' Mongo Beti'`))).toBe('BookRequest_author_length');
    expect(await refusedBy(request(`, "author"`, `, '${'a'.repeat(81)}'`))).toBe('BookRequest_author_length');
    expect(await refusedBy(request(`, "details"`, `, ''`))).toBe('BookRequest_details_length');
    expect(await refusedBy(request(`, "details"`, `, '${'d'.repeat(161)}'`))).toBe('BookRequest_details_length');
    expect(await refusedBy(request(`, "budgetXaf"`, `, 499`))).toBe('BookRequest_budget_range');
    expect(await refusedBy(request(`, "budgetXaf"`, `, 200001`))).toBe('BookRequest_budget_range');
    expect(await refusedBy(request(`, "supportCount"`, `, -1`))).toBe('BookRequest_support_count_not_negative');
    // FOUND carries its facts, and only FOUND does; one shop names itself and its copy's condition.
    expect(await refusedBy(request('', '', 'FOUND'))).toBe('BookRequest_found_facts');
    expect(await refusedBy(request(`, "foundAt", "foundShops", "foundPriceXaf"`, `, now(), 2, 3000`))).toBe('BookRequest_found_facts');
    expect(await refusedBy(request(`, "foundAt", "foundShops", "foundPriceXaf"`, `, now(), 1, 3000`, 'FOUND'))).toBe('BookRequest_found_facts');
    expect(await refusedBy(request(`, "foundAt", "foundShops", "foundPriceXaf", "foundShopName", "foundCondition"`, `, now(), 2, 3000, 'Page 237', 'GOOD'`, 'FOUND'))).toBe('BookRequest_found_facts');
    expect(await refusedBy(request(`, "foundAt", "foundShops", "foundPriceXaf"`, `, now(), 0, 3000`, 'FOUND'))).toBe('BookRequest_found_facts');
    expect(await refusedBy(request(`, "foundAt", "foundShops", "foundPriceXaf"`, `, now(), 2, 3000`, 'FOUND'))).toBeNull();
    expect(await refusedBy(request(`, "foundAt", "foundShops", "foundPriceXaf", "foundShopName", "foundCondition"`, `, now(), 1, 5500, 'Page 237', 'GOOD'`, 'FOUND'))).toBeNull();
    expect(await refusedBy(request(`, "author", "details", "budgetXaf", "acceptedCondition", "school"`, `, 'Mongo Beti', 'Édition 1954, tome 2', 4000, 'USED', true`))).toBeNull();

    // « moi aussi »: once per reader and request.
    const support = `INSERT INTO "RequestSupport" ("requestId", "userId") VALUES ('${REQUEST}', '${OTHER}')`;
    await db.query('BEGIN');
    try {
      await db.query(support);
      await expect(db.query(support)).rejects.toMatchObject({ constraint: 'RequestSupport_pkey' });
    } finally {
      await db.query('ROLLBACK');
    }
  });

  it('the rollback, in one transaction, drops what the migration added and forgets it; the migration applies again', async () => {
    await db.query(`INSERT INTO "RequestSupport" ("requestId", "userId") VALUES ('${REQUEST}', '${OTHER}')`);
    const FOUND = '00000000-0000-4000-8000-000000001144';
    await db.query(
      `INSERT INTO "BookRequest" ("id", "userId", "title", "city", "expiresAt", "status", "foundAt", "foundShops", "foundPriceXaf", "foundShopName", "foundCondition") VALUES ('${FOUND}', '${USER}', 'Ville cruelle', 'YAOUNDE', now() + interval '1 day', 'FOUND', now(), 1, 3000, 'Page 237', 'GOOD')`,
    );
    await db.query(`INSERT INTO "Notification" ("id", "userId", "kind", "refType", "refId") VALUES (gen_random_uuid(), '${USER}', 'REQUEST_FOUND', 'BookRequest', '${REQUEST}'), (gen_random_uuid(), '${USER}', 'REQUEST_ANSWERED', 'RequestAnswer', '${REQUEST}')`);
    // A request the owner hid, and one the reader dressed with a cover of their own upload.
    const HIDDEN = '00000000-0000-4000-8000-000000001145';
    const HIDDEN_FOUND = '00000000-0000-4000-8000-000000001146';
    const COVERED = '00000000-0000-4000-8000-000000001147';
    const UPLOAD = '00000000-0000-4000-8000-000000001148';
    await db.query(`INSERT INTO "BookRequest" ("id", "userId", "title", "city", "expiresAt", "hiddenAt") VALUES ('${HIDDEN}', '${USER}', 'Annonce déguisée', 'YAOUNDE', now() + interval '1 day', now())`);
    await db.query(
      `INSERT INTO "BookRequest" ("id", "userId", "title", "city", "expiresAt", "status", "foundAt", "foundShops", "foundPriceXaf", "hiddenAt") VALUES ('${HIDDEN_FOUND}', '${USER}', 'Le Vieux Nègre et la Médaille', 'YAOUNDE', now() + interval '1 day', 'FOUND', now(), 2, 3000, now())`,
    );
    await db.query(`INSERT INTO "PhotoUpload" ("id", "userId", "publicId") VALUES ('${UPLOAD}', '${USER}', 'binah/listings/reader-cover')`);
    await db.query(
      `INSERT INTO "BookRequest" ("id", "userId", "title", "city", "expiresAt", "photoUploadId", "photoUrl") VALUES ('${COVERED}', '${OTHER}', 'Une vie de boy', 'YAOUNDE', now() + interval '1 day', '${UPLOAD}', 'https://res.cloudinary.com/x/reader-cover.jpg')`,
    );
    const rollback = readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8');
    await db.query('BEGIN');
    await db.query(rollback);
    await db.query('COMMIT');
    expect(await columns()).toEqual([]);
    expect((await db.query(`SELECT 1 FROM information_schema.tables WHERE table_name = 'RequestSupport'`)).rowCount).toBe(0);
    expect((await db.query(`SELECT typname FROM pg_type WHERE typname = 'RequestCondition'`)).rows).toEqual([]);
    // A FOUND request goes back to OPEN (its found facts went with their columns).
    expect((await db.query(`SELECT "status"::text FROM "BookRequest" WHERE "id" = $1`, [FOUND])).rows).toEqual([{ status: 'OPEN' }]);
    // A hidden request stays out of sight: CLOSED, never OPEN again on the shops' list.
    expect((await db.query(`SELECT "id", "status"::text FROM "BookRequest" WHERE "id" IN ($1, $2) ORDER BY "id"`, [HIDDEN, HIDDEN_FOUND])).rows).toEqual([
      { id: HIDDEN, status: 'CLOSED' },
      { id: HIDDEN_FOUND, status: 'CLOSED' },
    ]);
    // The readers' covers: the request keeps its row, the upload goes, and PhotoUpload is a shop's again.
    expect((await db.query(`SELECT 1 FROM "BookRequest" WHERE "id" = $1`, [COVERED])).rowCount).toBe(1);
    expect((await db.query(`SELECT 1 FROM "PhotoUpload" WHERE "id" = $1`, [UPLOAD])).rowCount).toBe(0);
    expect((await db.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'PhotoUpload' AND column_name = 'userId'`)).rowCount).toBe(0);
    expect((await db.query(`SELECT is_nullable FROM information_schema.columns WHERE table_name = 'PhotoUpload' AND column_name = 'storeId'`)).rows).toEqual([{ is_nullable: 'NO' }]);
    expect((await db.query(`SELECT "kind"::text FROM "Notification"`)).rows).toEqual([{ kind: 'REQUEST_ANSWERED' }]);
    expect((await db.query(`SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = $1`, [MIGRATION])).rowCount).toBe(0);
    // The rest of the database is untouched.
    expect((await db.query(`SELECT 1 FROM "BookRequest" WHERE "id" = $1`, [REQUEST])).rowCount).toBe(1);

    await db.query(migrationSql(MIGRATION));
    expect(await columns()).toEqual(['author', 'hiddenAt', 'supportCount']);
  });
});
