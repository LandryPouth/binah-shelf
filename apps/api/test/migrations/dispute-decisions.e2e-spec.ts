import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migrations 20261218200000_dispute_decisions and 20261218200100_dispute_decided_kinds (story 09-05):
 * a decision is whole (DECIDED ⇔ its date, reason and side; by the owner; dated as its closing), its
 * reason 10–500, the admin detached when their account goes; then both rollbacks, in one transaction
 * each: the decision steps and outbox rows go, the decided dispute stays DECIDED with its outcome, and
 * the migrations apply again. On a scratch database of its own, built by replaying every migration before them.
 */
const MIGRATION = '20261218200000_dispute_decisions';
const KINDS = '20261218200100_dispute_decided_kinds';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_dispute_decisions_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000000951';
const ADMIN = '00000000-0000-4000-8000-000000000952';
const STORE = '00000000-0000-4000-8000-000000000953';
const ORDER = '00000000-0000-4000-8000-000000000954';
const LINE = '00000000-0000-4000-8000-000000000955';
const REASON = 'Les photos montrent le dégât.';

describe(`migrations ${MIGRATION} and ${KINDS}`, () => {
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

  /** A dispute row; DECIDED by default with a whole decision, `extra` overriding any column. */
  const dispute = (extra: Record<string, string> = {}) => {
    const columns = {
      id: 'gen_random_uuid()',
      orderId: `'${ORDER}'`,
      reason: `'MISSING_BOOK'`,
      itemIds: `ARRAY['${LINE}']::uuid[]`,
      refundItemIds: `ARRAY['${LINE}']::uuid[]`,
      status: `'DECIDED'`,
      outcome: `'REFUND_ITEMS'`,
      outcomeBy: `'OWNER'`,
      escalatedBy: `'READER'`,
      escalatedAt: `'2026-12-18 10:00'`,
      resolvedAt: `'2026-12-18 12:00'`,
      decidedAt: `'2026-12-18 12:00'`,
      decidedById: `'${ADMIN}'`,
      decisionReason: `'${REASON}'`,
      decidedAgainst: `'SHOP'`,
      ...extra,
    };
    return db.query(`INSERT INTO "Dispute" (${Object.keys(columns).map((c) => `"${c}"`).join(', ')}) VALUES (${Object.values(columns).join(', ')}) RETURNING "id"`);
  };
  const recorded = async (name: string) => {
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES (gen_random_uuid()::text, 'stub', now(), $1, 1)`, [name]);
  };
  const columnExists = async () => (await db.query(`SELECT 1 FROM information_schema.columns WHERE table_name = 'Dispute' AND column_name = 'decidedAt'`)).rowCount === 1;

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${USER}', 'Aïcha', 'aicha@example.test', now()), ('${ADMIN}', 'Admin', 'admin@example.test', now())`);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`);
    await db.query(
      `INSERT INTO "Order" ("id", "ref", "buyerId", "storeId", "mode", "status", "booksXaf", "deliveryFeeXaf", "totalXaf", "holdExpiresAt", "idempotencyKey") VALUES ('${ORDER}', 'BNH-1812-0002', '${USER}', '${STORE}', 'CUSTOMER_PICKUP', 'HANDED_OVER', 4000, 0, 4000, now(), gen_random_uuid())`,
    );
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('a decision is whole and by the owner, its reason 10–500; the rollbacks drop the decision steps, its outbox rows and its columns, keep the decided dispute, and the migrations apply again', async () => {
    await db.query(migrationSql(MIGRATION));
    await db.query(migrationSql(KINDS));

    const [{ id }] = (await dispute()).rows as [{ id: string }];
    for (const missing of ['decidedAt', 'decisionReason', 'decidedAgainst'])
      await expect(dispute({ [missing]: 'NULL', ...(missing === 'decidedAt' ? { resolvedAt: 'NULL' } : {}) })).rejects.toThrow(/Dispute_decision_whole|Dispute_closed_dated/);
    // Only the new check rejects these: a DECIDED dispute closed but without its decision date…
    await expect(dispute({ decidedAt: 'NULL' })).rejects.toThrow(/Dispute_decision_whole/);
    await expect(dispute({ outcomeBy: `'SHOP'` })).rejects.toThrow(/Dispute_decision_whole/);
    // …or without an author and an outcome (both NULL pass 09-04's check; a NULL must not pass this one).
    await expect(dispute({ outcomeBy: 'NULL', outcome: 'NULL', refundItemIds: `'{}'::uuid[]` })).rejects.toThrow(/Dispute_decision_whole/);
    await expect(dispute({ resolvedAt: `'2026-12-18 13:00'` })).rejects.toThrow(/Dispute_decision_whole/);
    // A decision's fields on a dispute that is not DECIDED.
    await expect(dispute({ status: `'RESOLVED'`, outcomeBy: `'SHOP'` })).rejects.toThrow(/Dispute_decision_whole/);
    await expect(dispute({ decisionReason: `'court'` })).rejects.toThrow(/Dispute_decision_reason_range/);
    await expect(dispute({ decisionReason: `'${'x'.repeat(501)}'` })).rejects.toThrow(/Dispute_decision_reason_range/);
    await expect(dispute({ decidedAgainst: `'NOBODY'` })).rejects.toThrow(/invalid input value for enum/);
    // The admin's account goes: the decision stays.
    await db.query(`DELETE FROM "User" WHERE "id" = $1`, [ADMIN]);
    expect((await db.query(`SELECT "decidedById", "decisionReason" FROM "Dispute" WHERE "id" = $1`, [id])).rows).toEqual([{ decidedById: null, decisionReason: REASON }]);

    await db.query(`INSERT INTO "DisputeMessage" ("id", "disputeId", "side", "kind", "itemIds") VALUES (gen_random_uuid(), $1, 'OWNER', 'DECIDED', ARRAY['${LINE}']::uuid[])`, [id]);
    await db.query(`INSERT INTO "Notification" ("id", "userId", "kind", "refType", "refId") VALUES (gen_random_uuid(), '${USER}', 'DISPUTE_DECIDED', 'Dispute', '${id}')`);

    await recorded(MIGRATION);
    await recorded(KINDS);
    for (const name of [KINDS, MIGRATION]) {
      await db.query('BEGIN');
      await db.query(rollbackSql(name));
      await db.query('COMMIT');
      expect((await db.query(`SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = $1`, [name])).rowCount).toBe(0);
    }
    expect((await db.query(`SELECT 1 FROM "DisputeMessage" WHERE "kind" = 'DECIDED'`)).rowCount).toBe(0);
    expect((await db.query(`SELECT 1 FROM "Notification" WHERE "kind" = 'DISPUTE_DECIDED'`)).rowCount).toBe(0);
    expect(await columnExists()).toBe(false);
    expect((await db.query(`SELECT 1 FROM pg_type WHERE typname = 'DisputeDecidedAgainst'`)).rowCount).toBe(0);
    expect((await db.query(`SELECT "status"::text AS s, "outcome"::text AS o FROM "Dispute" WHERE "id" = $1`, [id])).rows).toEqual([{ s: 'DECIDED', o: 'REFUND_ITEMS' }]);

    await db.query(migrationSql(MIGRATION));
    await db.query(migrationSql(KINDS));
    expect(await columnExists()).toBe(true);
    // Review 09-05 round 1: the kept DECIDED row is given back a whole decision (dated as its closing,
    // against no one, the reason pointing to the journal), and the CHECK is valid for every row.
    expect((await db.query(`SELECT "decidedAt" = "resolvedAt" AS dated, "decidedAgainst"::text AS side, "outcomeBy"::text AS by, "decisionReason" FROM "Dispute" WHERE "id" = $1`, [id])).rows).toEqual([
      { dated: true, side: 'NONE', by: 'OWNER', decisionReason: 'Décision enregistrée avant une remise en place de la base : voir le journal.' },
    ]);
    expect((await db.query(`SELECT convalidated FROM pg_constraint WHERE conname = 'Dispute_decision_whole'`)).rows).toEqual([{ convalidated: true }]);
    // A later update of that row still works: the reader's account deleted (forgetAccount detaches the opener).
    await db.query(`UPDATE "Dispute" SET "openedById" = NULL WHERE "id" = $1`, [id]);
    await dispute({ decidedById: 'NULL' });
  });
});
