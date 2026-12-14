import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261213190000_shared_meta_webhook (story 11-02): Meta's statuses on the outbox, the
 * « STOP » opt-out, one inbound row per message id. Each rule the database keeps refuses a row that
 * breaks it; then its rollback, in one transaction, takes the rows back to 11-01's states, drops
 * what it made and forgets the migration, which applies again. On a scratch database of its own.
 */
const MIGRATION = '20261213190000_shared_meta_webhook';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_meta_webhook_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000001201';
const REF = '00000000-0000-4000-8000-000000001204';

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

  it('each CHECK refuses the row that breaks it, and lets the right one through', async () => {
    expect(await refusedBy(notification(`, "status"`, `, 'DELIVERED'`))).toBe('Notification_sent_at_with_status');
    expect(await refusedBy(notification(`, "status", "sentAt"`, `, 'READ', now()`))).toBeNull();
    expect(await refusedBy(notification(`, "status", "sentAt", "skipReason"`, `, 'READ', now(), 'OPTED_OUT'`))).toBe('Notification_reason_with_status');
    expect(await refusedBy(notification(`, "status", "skipReason"`, `, 'SKIPPED', 'OPTED_OUT'`))).toBeNull();
    expect(await refusedBy(notification(`, "status", "skipReason"`, `, 'FAILED', 'OPTED_OUT'`))).toBe('Notification_reason_with_status');
    // Failed after the send, from Meta's status: its sentAt and code kept.
    expect(await refusedBy(notification(`, "status", "skipReason", "sentAt", "failedCode"`, `, 'FAILED', 'PROVIDER_ERROR', now(), 131026`))).toBeNull();
    expect(await refusedBy(notification(`, "status", "sentAt", "failedCode"`, `, 'SENT', now(), 131026`))).toBe('Notification_failed_code_when_failed');
    expect(await refusedBy(notification(`, "status", "skipReason", "failedCode"`, `, 'FAILED', 'TOO_MANY_ATTEMPTS', 131026`))).toBe('Notification_failed_code_when_failed');
    // 11-01's rules hold: SENT needs its sentAt, SKIPPED none.
    expect(await refusedBy(notification(`, "status"`, `, 'SENT'`))).toBe('Notification_sent_at_with_status');
    expect(await refusedBy(notification(`, "status", "skipReason", "sentAt"`, `, 'SKIPPED', 'REF_GONE', now()`))).toBe('Notification_sent_at_with_status');

    expect(await refusedBy(`INSERT INTO "WhatsAppOptOut" ("phoneE164") VALUES ('677123412')`)).toBe('WhatsAppOptOut_phone_e164');
    expect(await refusedBy(`INSERT INTO "WhatsAppOptOut" ("phoneE164") VALUES ('+237677123412')`)).toBeNull();

    const event = (status: string, at: string) =>
      `INSERT INTO "WhatsAppEvent" ("id", "wamid", "status", "metaTimestamp", "outcome") VALUES (gen_random_uuid(), 'wamid.in-1', '${status}', ${at}, 'IGNORED')`;
    await db.query('BEGIN');
    try {
      await db.query(event('inbound', `now()`));
      // Meta's retry of an inbound message may carry another time: still the same message.
      await expect(db.query(event('inbound', `now() + interval '1 minute'`))).rejects.toMatchObject({ constraint: 'WhatsAppEvent_inbound_wamid_key' });
    } finally {
      await db.query('ROLLBACK');
    }
    // Only an inbound text keeps a length (review 11-02 round 1, P3).
    const sized = (status: string) =>
      `INSERT INTO "WhatsAppEvent" ("id", "wamid", "status", "metaTimestamp", "outcome", "textLength") VALUES (gen_random_uuid(), 'wamid.in-2', '${status}', now(), 'IGNORED', 4)`;
    expect(await refusedBy(sized('delivered'))).toBe('WhatsAppEvent_text_length_inbound');
    await db.query('BEGIN');
    try {
      await db.query(sized('inbound'));
    } finally {
      await db.query('ROLLBACK');
    }
  });

  it('the rollback, in one transaction, takes rows back to 11-01, drops what it made and forgets it; the migration applies again', async () => {
    await db.query(notification(`, "status", "sentAt"`, `, 'READ', now()`));
    await db.query(notification(`, "status", "skipReason"`, `, 'SKIPPED', 'OPTED_OUT'`));
    await db.query(notification(`, "status", "skipReason", "sentAt", "failedCode"`, `, 'FAILED', 'PROVIDER_ERROR', now(), 131026`));
    await db.query(`INSERT INTO "WhatsAppOptOut" ("phoneE164") VALUES ('+237677123412')`);

    const rollback = readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8');
    await db.query('BEGIN');
    await db.query(rollback);
    await db.query('COMMIT');
    const rows = await db.query(`SELECT "status"::text, "skipReason"::text, "sentAt" IS NOT NULL AS sent FROM "Notification" ORDER BY "status"::text`);
    expect(rows.rows).toEqual([
      { status: 'FAILED', skipReason: 'PROVIDER_ERROR', sent: false },
      { status: 'SENT', skipReason: null, sent: true },
      { status: 'SKIPPED', skipReason: 'NO_VERIFIED_NUMBER', sent: false },
    ]);
    expect((await db.query(`SELECT 1 FROM information_schema.tables WHERE table_name = 'WhatsAppOptOut'`)).rowCount).toBe(0);
    expect((await db.query(`SELECT 1 FROM information_schema.columns WHERE table_name = 'Notification' AND column_name = 'failedCode'`)).rowCount).toBe(0);
    expect((await db.query(`SELECT 1 FROM information_schema.columns WHERE table_name = 'WhatsAppEvent' AND column_name = 'textLength'`)).rowCount).toBe(0);
    const values = await db.query(`SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname IN ('NotificationStatus', 'NotificationSkipReason') AND enumlabel IN ('DELIVERED', 'READ', 'OPTED_OUT')`);
    expect(values.rows).toEqual([]);
    expect((await db.query(`SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = $1`, [MIGRATION])).rowCount).toBe(0);
    // 11-01's CHECKs are back.
    expect(await refusedBy(notification(`, "status"`, `, 'SENT'`))).toBe('Notification_sent_at_with_status');

    await db.query('BEGIN');
    await db.query(migrationSql(MIGRATION));
    await db.query('COMMIT');
    expect((await db.query(`SELECT 1 FROM information_schema.tables WHERE table_name = 'WhatsAppOptOut'`)).rowCount).toBe(1);
  });
});
