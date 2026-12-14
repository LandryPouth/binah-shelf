import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261213210000_notification_preferences (story 11-03): the reader's consent per number,
 * one switch per kind, two new SKIPPED reasons. Each rule refuses the row that breaks it; then its
 * rollback, in one transaction, takes the rows back to 11-02's reasons, drops what it made and
 * forgets the migration, which applies again. On a scratch database of its own.
 */
const MIGRATION = '20261213210000_notification_preferences';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_notification_preferences_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000001301';
const REF = '00000000-0000-4000-8000-000000001304';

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

  const notification = (columns: string, values: string) =>
    `INSERT INTO "Notification" ("id", "userId", "kind", "refType", "refId"${columns}) VALUES (gen_random_uuid(), '${USER}', 'REQUEST_ANSWERED', 'RequestAnswer', '${REF}'${values})`;

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(PRISMA_MIGRATIONS_TABLE);
    // As Prisma applies it: its own transaction (the enum values it adds are not usable inside it).
    await db.query('BEGIN');
    await db.query(migrationSql(MIGRATION));
    await db.query('COMMIT');
    await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "migration_name", "finished_at", "applied_steps_count") VALUES (gen_random_uuid(), 'x', '${MIGRATION}', now(), 1)`);
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${USER}', 'Aïcha', 'aicha@example.test', now())`);
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('each rule refuses the row that breaks it, and lets the right one through', async () => {
    expect(await refusedBy(notification(`, "status", "skipReason"`, `, 'SKIPPED', 'NO_CONSENT'`))).toBeNull();
    expect(await refusedBy(notification(`, "status", "skipReason"`, `, 'SKIPPED', 'KIND_OFF'`))).toBeNull();
    expect(await refusedBy(notification(`, "status", "skipReason"`, `, 'FAILED', 'NO_CONSENT'`))).toBe('Notification_reason_with_status');
    expect(await refusedBy(notification(`, "status", "skipReason"`, `, 'FAILED', 'KIND_OFF'`))).toBe('Notification_reason_with_status');
    // 11-02's reasons still hold.
    expect(await refusedBy(notification(`, "status", "skipReason"`, `, 'SKIPPED', 'OPTED_OUT'`))).toBeNull();

    const consent = (phone: string) => `INSERT INTO "NotificationConsent" ("userId", "phoneE164", "consentedAt") VALUES ('${USER}', '${phone}', now())`;
    expect(await refusedBy(consent('677123412'))).toBe('NotificationConsent_phone_e164');
    expect(await refusedBy(consent('+237677123412'))).toBeNull();
    // One consent per reader.
    await db.query('BEGIN');
    try {
      await db.query(consent('+237677123412'));
      await expect(db.query(consent('+237677123499'))).rejects.toMatchObject({ constraint: 'NotificationConsent_pkey' });
    } finally {
      await db.query('ROLLBACK');
    }
    // One switch per reader and kind.
    const preference = `INSERT INTO "NotificationPreference" ("userId", "kind", "enabled", "updatedAt") VALUES ('${USER}', 'SHELF_PRICE_DROP', true, now())`;
    await db.query('BEGIN');
    try {
      await db.query(preference);
      await expect(db.query(preference)).rejects.toMatchObject({ constraint: 'NotificationPreference_pkey' });
    } finally {
      await db.query('ROLLBACK');
    }
  });

  it('the rollback, in one transaction, takes rows back to 11-02, drops what it made and forgets it; the migration applies again', async () => {
    await db.query(notification(`, "status", "skipReason"`, `, 'SKIPPED', 'NO_CONSENT'`));
    await db.query(notification(`, "status", "skipReason"`, `, 'SKIPPED', 'KIND_OFF'`));
    await db.query(notification(`, "status", "skipReason"`, `, 'SKIPPED', 'OPTED_OUT'`));
    await db.query(`INSERT INTO "NotificationConsent" ("userId", "phoneE164", "consentedAt") VALUES ('${USER}', '+237677123412', now())`);
    await db.query(`INSERT INTO "NotificationPreference" ("userId", "kind", "enabled", "updatedAt") VALUES ('${USER}', 'REQUEST_ANSWERED', true, now())`);

    const rollback = readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8');
    await db.query('BEGIN');
    await db.query(rollback);
    await db.query('COMMIT');
    const rows = await db.query(`SELECT "skipReason"::text AS reason FROM "Notification" ORDER BY 1`);
    expect(rows.rows).toEqual([{ reason: 'NO_VERIFIED_NUMBER' }, { reason: 'NO_VERIFIED_NUMBER' }, { reason: 'OPTED_OUT' }]);
    const tables = await db.query(`SELECT 1 FROM information_schema.tables WHERE table_name IN ('NotificationConsent', 'NotificationPreference')`);
    expect(tables.rowCount).toBe(0);
    const values = await db.query(`SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'NotificationSkipReason' AND enumlabel IN ('NO_CONSENT', 'KIND_OFF')`);
    expect(values.rows).toEqual([]);
    expect((await db.query(`SELECT 1 FROM pg_type WHERE typname = 'NotificationPreferenceKind'`)).rowCount).toBe(0);
    expect((await db.query(`SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = $1`, [MIGRATION])).rowCount).toBe(0);
    // 11-02's CHECK is back: OPTED_OUT is no FAILED reason.
    expect(await refusedBy(notification(`, "status", "skipReason"`, `, 'FAILED', 'OPTED_OUT'`))).toBe('Notification_reason_with_status');

    await db.query('BEGIN');
    await db.query(migrationSql(MIGRATION));
    await db.query('COMMIT');
    expect((await db.query(`SELECT 1 FROM information_schema.tables WHERE table_name = 'NotificationConsent'`)).rowCount).toBe(1);
    // Review 11-03 round 2: each verification finds the consents for its number by index.
    expect((await db.query(`SELECT 1 FROM pg_indexes WHERE tablename = 'NotificationConsent' AND indexname = 'NotificationConsent_phoneE164_idx'`)).rowCount).toBe(1);
  });
});
