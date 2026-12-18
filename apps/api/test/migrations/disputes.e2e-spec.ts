import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migrations 20261218100000_disputes and 20261218100100_dispute_notifications (story 09-04): one open
 * dispute per order (partial unique index), the CHECKs of a dispute, its thread and its photos, the two
 * outbox kinds; then both rollbacks, in one transaction each: the tables and types go, the order stays,
 * and the migrations apply again. On a scratch database of its own (`<test db>_disputes_migration_test`),
 * built by replaying every migration before them.
 */
const MIGRATION = '20261218100000_disputes';
const NOTIFICATIONS = '20261218100100_dispute_notifications';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_disputes_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000000941';
const STORE = '00000000-0000-4000-8000-000000000942';
const ORDER = '00000000-0000-4000-8000-000000000943';
const LINE = '00000000-0000-4000-8000-000000000944';
const UPLOAD = '00000000-0000-4000-8000-000000000945';
const URL_OK = 'https://res.cloudinary.com/binah-test/image/upload/v1/binah-test/listings/a.jpg';

describe(`migrations ${MIGRATION} and ${NOTIFICATIONS}`, () => {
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

  const dispute = (status = 'OPEN', extra: Record<string, unknown> = {}) => {
    const columns = { id: 'gen_random_uuid()', orderId: `'${ORDER}'`, reason: `'MISSING_BOOK'`, itemIds: `ARRAY['${LINE}']::uuid[]`, status: `'${status}'`, ...extra };
    return db.query(`INSERT INTO "Dispute" (${Object.keys(columns).map((c) => `"${c}"`).join(', ')}) VALUES (${Object.values(columns).join(', ')}) RETURNING "id"`);
  };
  const entry = (disputeId: string, kind: string, text: string | null, disagreeReason: string | null = null) =>
    db.query(`INSERT INTO "DisputeMessage" ("id", "disputeId", "side", "kind", "text", "disagreeReason") VALUES (gen_random_uuid(), $1, 'READER', $2::"DisputeEntryKind", $3, $4::"DisputeDisagreeReason") RETURNING "id"`, [
      disputeId,
      kind,
      text,
      disagreeReason,
    ]);
  const tableExists = async () => (await db.query(`SELECT to_regclass('"Dispute"') AS t`)).rows[0].t !== null;
  const recorded = async (name: string) => {
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES (gen_random_uuid()::text, 'stub', now(), $1, 1)`, [name]);
  };

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${USER}', 'Aïcha', 'aicha@example.test', now())`);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`);
    await db.query(
      `INSERT INTO "Order" ("id", "ref", "buyerId", "storeId", "mode", "status", "booksXaf", "deliveryFeeXaf", "totalXaf", "holdExpiresAt", "idempotencyKey") VALUES ('${ORDER}', 'BNH-1812-0001', '${USER}', '${STORE}', 'CUSTOMER_PICKUP', 'HANDED_OVER', 4000, 0, 4000, now(), gen_random_uuid())`,
    );
    await db.query(`INSERT INTO "PhotoUpload" ("id", "userId", "publicId") VALUES ('${UPLOAD}', '${USER}', 'binah-test/listings/a')`);
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('one open dispute per order; a dispute, its thread and its photos stay coherent; the rollbacks drop it all, keep the order, and the migrations apply again', async () => {
    await db.query(migrationSql(MIGRATION));
    await db.query(migrationSql(NOTIFICATIONS));

    const [{ id }] = (await dispute()).rows as [{ id: string }];
    await expect(dispute('ESCALATED', { escalatedBy: `'SYSTEM'`, escalatedAt: 'now()' })).rejects.toThrow(/Dispute_one_open_per_order/);
    // A settled one does not count: the reader may open again within the window.
    await dispute('RESOLVED', { outcome: `'NO_REFUND'`, outcomeBy: `'SHOP'`, resolvedAt: 'now()' });
    await expect(dispute('RESOLVED', { outcome: `'NO_REFUND'`, outcomeBy: `'SHOP'` })).rejects.toThrow(/Dispute_closed_dated/);
    await expect(dispute('RESOLVED', { outcome: `'REFUND_ITEMS'`, outcomeBy: `'SHOP'`, resolvedAt: 'now()' })).rejects.toThrow(/Dispute_outcome_whole/);
    await expect(dispute('RESOLVED', { outcome: `'NO_REFUND'`, resolvedAt: 'now()' })).rejects.toThrow(/Dispute_outcome_whole/);
    await expect(dispute('DECIDED', { itemIds: `'{}'::uuid[]`, resolvedAt: 'now()' })).rejects.toThrow(/Dispute_items_present/);
    await expect(dispute('DECIDED', { escalatedBy: `'READER'`, resolvedAt: 'now()' })).rejects.toThrow(/Dispute_escalation_whole/);

    await expect(entry(id, 'OPENED', null)).rejects.toThrow(/DisputeMessage_text_kind/);
    await expect(entry(id, 'RESOLVED', 'Un texte assez long.')).rejects.toThrow(/DisputeMessage_text_kind/);
    await expect(entry(id, 'MESSAGE', 'court')).rejects.toThrow(/DisputeMessage_text_range/);
    await expect(entry(id, 'MESSAGE', 'x'.repeat(1001))).rejects.toThrow(/DisputeMessage_text_range/);
    await expect(entry(id, 'DISAGREE', 'Un texte assez long.')).rejects.toThrow(/DisputeMessage_disagree_reason/);
    await entry(id, 'DISAGREE', 'Un texte assez long.', 'OTHER');
    const [{ id: messageId }] = (await entry(id, 'OPENED', '📚'.repeat(10))).rows as [{ id: string }];

    const photo = (position: number, url = URL_OK) =>
      db.query(`INSERT INTO "DisputePhoto" ("id", "messageId", "uploadId", "position", "url") VALUES (gen_random_uuid(), $1, $2, $3, $4)`, [messageId, UPLOAD, position, url]);
    await expect(photo(3)).rejects.toThrow(/DisputePhoto_position_range/);
    await expect(photo(0, 'https://evil.example/a.jpg')).rejects.toThrow(/DisputePhoto_url_allowed/);
    await photo(0);
    await expect(photo(1)).rejects.toThrow(/DisputePhoto_uploadId_key/);
    // A commercial record: the order cannot go while a dispute holds it.
    await expect(db.query(`DELETE FROM "Order" WHERE "id" = $1`, [ORDER])).rejects.toThrow(/Dispute_orderId_fkey/);
    await db.query(`INSERT INTO "Notification" ("id", "userId", "kind", "refType", "refId") VALUES (gen_random_uuid(), '${USER}', 'DISPUTE_OPENED', 'Dispute', '${id}')`);

    await recorded(NOTIFICATIONS);
    await recorded(MIGRATION);
    for (const name of [NOTIFICATIONS, MIGRATION]) {
      await db.query('BEGIN');
      await db.query(rollbackSql(name));
      await db.query('COMMIT');
      expect((await db.query(`SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = $1`, [name])).rowCount).toBe(0);
    }
    expect((await db.query(`SELECT 1 FROM "Notification" WHERE "kind" IN ('DISPUTE_OPENED', 'DISPUTE_ANSWERED')`)).rowCount).toBe(0);
    expect(await tableExists()).toBe(false);
    expect((await db.query(`SELECT 1 FROM pg_type WHERE typname IN ('DisputeReason', 'DisputeStatus', 'DisputeEntryKind', 'DisputePhoto')`)).rowCount).toBe(0);
    expect((await db.query(`SELECT "status"::text AS s FROM "Order" WHERE "id" = $1`, [ORDER])).rows).toEqual([{ s: 'HANDED_OVER' }]);
    expect((await db.query(`SELECT 1 FROM "PhotoUpload" WHERE "id" = $1`, [UPLOAD])).rowCount).toBe(1);

    await db.query(migrationSql(MIGRATION));
    await db.query(migrationSql(NOTIFICATIONS));
    expect(await tableExists()).toBe(true);
    await dispute();
  });
});
