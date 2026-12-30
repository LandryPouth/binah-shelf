import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261218300000_payments (story 08-01): one collection per order and one open operation per
 * payment (partial unique indexes: the last guard against a second collection), the CHECKs of an
 * amount, a number and a final operation; then its rollback, in one transaction: the tables and types
 * go, the order stays, and the migration applies again. On a scratch database of its own
 * (`<test db>_payments_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20261218300000_payments';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_payments_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000000811';
const STORE = '00000000-0000-4000-8000-000000000812';
const ORDER = '00000000-0000-4000-8000-000000000813';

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

  const intent = (purpose = 'COLLECTION', amount = 14_000, msisdn = '671731430') =>
    db.query(`INSERT INTO "PaymentIntent" ("id", "orderId", "purpose", "amountXaf", "operator", "msisdn", "updatedAt") VALUES (gen_random_uuid(), $1, $2::"PaymentPurpose", $3, 'MTN', $4, now()) RETURNING "id"`, [ORDER, purpose, amount, msisdn]);
  const operation = (intentId: string, state: string, extra: Record<string, string> = {}) => {
    const columns = { id: 'gen_random_uuid()', intentId: `'${intentId}'`, kind: `'COLLECT'`, state: `'${state}'`, ...extra };
    return db.query(`INSERT INTO "ProviderOperation" (${Object.keys(columns).map((c) => `"${c}"`).join(', ')}) VALUES (${Object.values(columns).join(', ')})`);
  };
  const tableExists = async () => (await db.query(`SELECT to_regclass('"PaymentIntent"') AS t`)).rows[0].t !== null;

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${USER}', 'Aïcha', 'aicha@example.test', now())`);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`);
    await db.query(
      `INSERT INTO "Order" ("id", "ref", "buyerId", "storeId", "mode", "status", "booksXaf", "deliveryFeeXaf", "totalXaf", "holdExpiresAt", "idempotencyKey") VALUES ('${ORDER}', 'BNH-1812-0001', '${USER}', '${STORE}', 'CUSTOMER_PICKUP', 'PENDING_PAYMENT', 14000, 0, 14000, now(), gen_random_uuid())`,
    );
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('one collection per order, one open operation per payment, coherent rows; the rollback keeps the order and the migration applies again', async () => {
    await db.query(migrationSql(MIGRATION));

    await expect(intent('COLLECTION', 0)).rejects.toThrow(/PaymentIntent_amount_positive/);
    await expect(intent('COLLECTION', 14_000, '+237671731430')).rejects.toThrow(/PaymentIntent_msisdn_shape/);
    await expect(intent('COLLECTION', 14_000, '*******30')).rejects.toThrow(/PaymentIntent_masked_when_deleted/);
    const [{ id }] = (await intent()).rows as [{ id: string }];
    await expect(intent()).rejects.toThrow(/PaymentIntent_collection_once/);
    await db.query(`UPDATE "PaymentIntent" SET "payerDeletedAt" = now(), "msisdn" = '*******30' WHERE "id" = '${id}'`);
    // Refunds are several per order (08-07).
    await intent('REFUND', 1_000);
    await intent('REFUND', 2_000);

    await operation(id, 'CANCELLED', { settledAt: 'now()' });
    await operation(id, 'UNKNOWN');
    for (const open of ['SENDING', 'UNKNOWN']) await expect(operation(id, open)).rejects.toThrow(/ProviderOperation_one_open/);
    await expect(operation(id, 'ACCEPTED', { idoper: `'OP2'` })).rejects.toThrow(/ProviderOperation_one_open/);
    await expect(operation(id, 'ACCEPTED')).rejects.toThrow(/ProviderOperation_idoper_when_inserted/);
    await expect(operation(id, 'CANCELLED')).rejects.toThrow(/ProviderOperation_settled_when_final/);
    await expect(operation(id, 'SUCCEEDED', { idoper: `'OP3'`, settledAt: 'now()' })).rejects.toThrow(/ProviderOperation_outcome_when_collected/);
    await expect(db.query(`DELETE FROM "Order" WHERE "id" = '${ORDER}'`)).rejects.toThrow(/PaymentIntent_orderId_fkey/);

    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES (gen_random_uuid()::text, 'stub', now(), $1, 1)`, [MIGRATION]);
    await db.query('BEGIN');
    await db.query(rollbackSql(MIGRATION));
    await db.query('COMMIT');
    expect(await tableExists()).toBe(false);
    expect((await db.query(`SELECT count(*)::int AS n FROM "_prisma_migrations"`)).rows[0].n).toBe(0);
    expect((await db.query(`SELECT "status"::text AS s FROM "Order" WHERE "id" = '${ORDER}'`)).rows[0].s).toBe('PENDING_PAYMENT');
    await db.query(migrationSql(MIGRATION));
    expect(await tableExists()).toBe(true);
  });
});
