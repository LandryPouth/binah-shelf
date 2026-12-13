import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261213170000_book_requests_and_notifications (story 11-01, review round 1): each
 * rule the database keeps refuses a row that breaks it, whatever the writer; then its rollback,
 * in one transaction, drops the three tables and their types and forgets the migration, which
 * applies again. On a scratch database of its own, built by replaying every migration before it.
 */
const MIGRATION = '20261213170000_book_requests_and_notifications';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_requests_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000001101';
const STORE = '00000000-0000-4000-8000-000000001102';
const REQUEST = '00000000-0000-4000-8000-000000001103';
const REF = '00000000-0000-4000-8000-000000001104';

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

  const tables = async () =>
    (
      await db.query(`SELECT table_name FROM information_schema.tables WHERE table_name IN ('BookRequest', 'RequestAnswer', 'Notification') ORDER BY table_name`)
    ).rows.map((row) => row.table_name);

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(migrationSql(MIGRATION));
    await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "migration_name", "finished_at", "applied_steps_count") VALUES (gen_random_uuid(), 'x', '${MIGRATION}', now(), 1)`);
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${USER}', 'Aïcha', 'aicha@example.test', now())`);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`);
    await db.query(`INSERT INTO "BookRequest" ("id", "userId", "title", "city", "expiresAt") VALUES ('${REQUEST}', '${USER}', 'Le Monde s’effondre', 'YAOUNDE', now() + interval '60 days')`);
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('each CHECK refuses the row that breaks it, and lets the right one through', async () => {
    const request = (title: string, expires = `now() + interval '1 day'`) =>
      `INSERT INTO "BookRequest" ("id", "userId", "title", "city", "expiresAt") VALUES (gen_random_uuid(), '${USER}', '${title}', 'YAOUNDE', ${expires})`;
    expect(await refusedBy(request('L'))).toBe('BookRequest_title_length');
    expect(await refusedBy(request(' Le Monde'))).toBe('BookRequest_title_length');
    expect(await refusedBy(request('x'.repeat(121)))).toBe('BookRequest_title_length');
    expect(await refusedBy(request('Le Monde', `now() - interval '1 day'`))).toBe('BookRequest_expires_after_created');
    expect(await refusedBy(request('Le Monde'))).toBeNull();

    const answer = (price: number) => `INSERT INTO "RequestAnswer" ("id", "requestId", "storeId", "priceXaf") VALUES (gen_random_uuid(), '${REQUEST}', '${STORE}', ${price})`;
    expect(await refusedBy(answer(99))).toBe('RequestAnswer_price_range');
    expect(await refusedBy(answer(500_001))).toBe('RequestAnswer_price_range');
    expect(await refusedBy(answer(5500))).toBeNull();

    const notification = (columns: string, values: string) =>
      `INSERT INTO "Notification" ("id", "userId", "kind", "refType", "refId"${columns}) VALUES (gen_random_uuid(), '${USER}', 'REQUEST_ANSWERED', 'RequestAnswer', '${REF}'${values})`;
    expect(await refusedBy(notification(`, "status"`, `, 'SENT'`))).toBe('Notification_sent_at_with_status');
    expect(await refusedBy(notification(`, "sentAt"`, `, now()`))).toBe('Notification_sent_at_with_status');
    expect(await refusedBy(notification(`, "status", "skipReason"`, `, 'SKIPPED', 'PROVIDER_ERROR'`))).toBe('Notification_reason_with_status');
    expect(await refusedBy(notification(`, "status"`, `, 'FAILED'`))).toBe('Notification_reason_with_status');
    expect(await refusedBy(notification(`, "skipReason"`, `, 'REF_GONE'`))).toBe('Notification_reason_with_status');
    expect(await refusedBy(notification(`, "status"`, `, 'SENDING'`))).toBe('Notification_claimed_when_sending');
    expect(await refusedBy(notification(`, "attempts"`, `, -1`))).toBe('Notification_attempts_not_negative');
    expect(await refusedBy(notification(`, "status", "claimedAt", "attempts"`, `, 'SENDING', now(), 1`))).toBeNull();
    expect(await refusedBy(notification(`, "status", "skipReason", "attempts"`, `, 'FAILED', 'TOO_MANY_ATTEMPTS', 5`))).toBeNull();
    expect(await refusedBy(notification(`, "status", "skipReason"`, `, 'SKIPPED', 'REF_GONE'`))).toBeNull();
  });

  it('the rollback, in one transaction, drops what the migration made and forgets it; the migration applies again', async () => {
    const rollback = readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8');
    await db.query('BEGIN');
    await db.query(rollback);
    await db.query('COMMIT');
    expect(await tables()).toEqual([]);
    const types = await db.query(`SELECT typname FROM pg_type WHERE typname IN ('NotificationKind', 'NotificationChannel', 'NotificationStatus', 'NotificationSkipReason', 'BookRequestStatus')`);
    expect(types.rows).toEqual([]);
    expect((await db.query(`SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = $1`, [MIGRATION])).rowCount).toBe(0);
    // The rest of the database is untouched.
    expect((await db.query(`SELECT 1 FROM "User" WHERE "id" = $1`, [USER])).rowCount).toBe(1);
    expect((await db.query(`SELECT 1 FROM "Store" WHERE "id" = $1`, [STORE])).rowCount).toBe(1);

    await db.query(migrationSql(MIGRATION));
    expect(await tables()).toEqual(['BookRequest', 'Notification', 'RequestAnswer']);
  });
});
