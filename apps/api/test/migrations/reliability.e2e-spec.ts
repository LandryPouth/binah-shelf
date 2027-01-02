import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20270102010000_reliability (story 18-01): the reliability facts and faults, and the
 * owner's « bad faith » on a decision. The database refuses, whoever writes (here: plain SQL), a fact
 * counting before it is settled, a fault naming both parties or neither, a weight outside the scale,
 * half a voiding, an end before the start, and bad faith without a side. Its rollback leaves the
 * database as before, and it applies again. On a scratch database of its own
 * (`<test db>_reliability_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20270102010000_reliability';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) => readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
const rollbackSql = readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8');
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_reliability_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000001801';
const STORE = '00000000-0000-4000-8000-000000001802';
const ORDER = '00000000-0000-4000-8000-000000001803';
/** A dispute decided before the migration: it gets `badFaith` false. */
const DECIDED = '00000000-0000-4000-8000-000000001804';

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

  /** What the migration adds, as the catalogue of the database names it. */
  const added = async () => ({
    tables: (await db.query(`SELECT tablename FROM pg_tables WHERE tablename LIKE 'Reliability%' ORDER BY 1`)).rows.map((row) => row.tablename as string),
    types: (await db.query(`SELECT typname FROM pg_type WHERE typname LIKE 'Reliability%' AND typtype = 'e' ORDER BY 1`)).rows.map((row) => row.typname as string),
    column: (await db.query(`SELECT 1 FROM information_schema.columns WHERE table_name = 'Dispute' AND column_name = 'badFaith'`)).rowCount,
    check: (await db.query(`SELECT 1 FROM pg_constraint WHERE conname = 'Dispute_bad_faith_side'`)).rowCount,
    index: (await db.query(`SELECT 1 FROM pg_indexes WHERE indexname = 'Order_handedOverAt_idx'`)).rowCount,
  });
  const NOTHING = { tables: [], types: [], column: 0, check: 0, index: 0 };
  const ALL = { tables: ['ReliabilityFact', 'ReliabilityFault'], types: ['ReliabilityFaultKind', 'ReliabilityOrigin', 'ReliabilityParty'], column: 1, check: 1, index: 1 };

  const fact = (settledAt: string | null, forReader: boolean, forShop: boolean) =>
    db.query(`INSERT INTO "ReliabilityFact" ("orderId", "readerId", "storeId", "at", "settledAt", "forReader", "forShop") VALUES ($1, $2, $3, '2027-03-01', $4, $5, $6)`, [
      ORDER,
      USER,
      STORE,
      settledAt,
      forReader,
      forShop,
    ]);

  type Fault = { party: string; userId?: string | null; storeId?: string | null; halfPoints?: number; voidedAt?: string | null; voidReason?: string | null; expiresAt?: string; originId?: string };
  const fault = ({ party, userId = null, storeId = null, halfPoints = 2, voidedAt = null, voidReason = null, expiresAt = '2028-03-01', originId = randomUUID() }: Fault) =>
    db.query(
      `INSERT INTO "ReliabilityFault" ("id", "party", "userId", "storeId", "kind", "halfPoints", "originKind", "originId", "at", "expiresAt", "voidedAt", "voidReason")
       VALUES (gen_random_uuid(), $1::"ReliabilityParty", $2, $3, 'DISPUTE_LOST', $4, 'DISPUTE', $5, '2027-03-01', $6, $7, $8)`,
      [party, userId, storeId, halfPoints, originId, expiresAt, voidedAt, voidReason],
    );

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}" WITH (FORCE)`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ($1, 'Aïcha', 'aicha-1801@example.com', now())`, [USER]);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ($1, 'shop-1801', 'Shop', 'Bastos', now())`, [STORE]);
    await db.query(
      `INSERT INTO "Order" ("id", "ref", "buyerId", "storeId", "mode", "status", "booksXaf", "deliveryFeeXaf", "totalXaf", "holdExpiresAt", "idempotencyKey", "commissionRateBps", "providerFeeBps", "buyerShareBps", "buyerFeeXaf", "shopFeeXaf")
       VALUES ($1, 'BNH-0101-1801', $2, $3, 'CUSTOMER_PICKUP', 'HANDED_OVER', 5000, 0, 5000, now(), gen_random_uuid(), 0, 0, 10000, 0, 0)`,
      [ORDER, USER, STORE],
    );
    await db.query(
      `INSERT INTO "Dispute" ("id", "orderId", "reason", "itemIds", "status", "outcome", "outcomeBy", "resolvedAt", "decidedAt", "decisionReason", "decidedAgainst")
       VALUES ($1, $2, 'WRONG_BOOK', ARRAY[gen_random_uuid()], 'DECIDED', 'NO_REFUND', 'OWNER', '2026-12-20', '2026-12-20', 'Décision d’avant la story.', 'NONE')`,
      [DECIDED, ORDER],
    );
    expect(await added()).toEqual(NOTHING);
    await db.query(migrationSql(MIGRATION));
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}" WITH (FORCE)`);
  });

  it('adds its tables, types, column, check and index, and no bad faith to an old decision', async () => {
    expect(await added()).toEqual(ALL);
    expect((await db.query(`SELECT "badFaith" FROM "Dispute" WHERE "id" = $1`, [DECIDED])).rows).toEqual([{ badFaith: false }]);
  });

  it('refuses bad faith without a side', async () => {
    const tick = () => db.query(`UPDATE "Dispute" SET "badFaith" = true WHERE "id" = $1`, [DECIDED]);
    await expect(tick()).rejects.toThrow('Dispute_bad_faith_side');
    await db.query(`UPDATE "Dispute" SET "decidedAgainst" = 'SHOP' WHERE "id" = $1`, [DECIDED]);
    await expect(tick()).resolves.toBeDefined();
    await db.query(`UPDATE "Dispute" SET "badFaith" = false, "decidedAgainst" = 'NONE' WHERE "id" = $1`, [DECIDED]);
    // A dispute with no decision has a NULL side: refused too, not « unknown » and passed.
    await expect(db.query(`INSERT INTO "Dispute" ("id", "orderId", "reason", "itemIds", "badFaith") VALUES (gen_random_uuid(), $1, 'WRONG_BOOK', ARRAY[gen_random_uuid()], true)`, [ORDER])).rejects.toThrow(
      'Dispute_bad_faith_side',
    );
  });

  it('refuses a fact that counts before it is settled', async () => {
    await expect(fact(null, true, false)).rejects.toThrow('ReliabilityFact_waiting');
    await expect(fact(null, false, true)).rejects.toThrow('ReliabilityFact_waiting');
    await fact(null, false, false);
    await db.query(`UPDATE "ReliabilityFact" SET "settledAt" = '2027-03-02', "forShop" = true WHERE "orderId" = $1`, [ORDER]);
    // One fact per order.
    await expect(fact(null, false, false)).rejects.toThrow('ReliabilityFact_pkey');
  });

  it('refuses a fault that does not name exactly its party', async () => {
    const refused = [
      { party: 'READER' },
      { party: 'READER', storeId: STORE },
      { party: 'READER', userId: USER, storeId: STORE },
      { party: 'SHOP' },
      { party: 'SHOP', userId: USER },
      { party: 'SHOP', userId: USER, storeId: STORE },
    ];
    for (const row of refused) await expect(fault(row)).rejects.toThrow('ReliabilityFault_party');
    await fault({ party: 'READER', userId: USER });
    await fault({ party: 'SHOP', storeId: STORE });
  });

  it('refuses a weight outside the scale, half a voiding, an end before the start and a second fault of one origin', async () => {
    const mine = { party: 'SHOP', storeId: STORE };
    for (const halfPoints of [0, 3, 5, -1]) await expect(fault({ ...mine, halfPoints })).rejects.toThrow('ReliabilityFault_points');
    await expect(fault({ ...mine, voidedAt: '2027-04-01' })).rejects.toThrow('ReliabilityFault_void_whole');
    await expect(fault({ ...mine, voidReason: 'LISTING_RESTORED' })).rejects.toThrow('ReliabilityFault_void_whole');
    await expect(fault({ ...mine, expiresAt: '2027-03-01' })).rejects.toThrow('ReliabilityFault_expiry');
    const originId = randomUUID();
    await fault({ ...mine, originId, voidedAt: '2027-04-01', voidReason: 'LISTING_RESTORED', halfPoints: 4 });
    await expect(fault({ ...mine, originId, halfPoints: 1 })).rejects.toThrow('ReliabilityFault_originKind_originId_key');
  });

  it('is undone by its down file, which leaves the rest, and applies again', async () => {
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES (gen_random_uuid()::text, 'stub', now(), $1, 1)`, [MIGRATION]);
    await db.query(rollbackSql);
    expect(await added()).toEqual(NOTHING);
    expect((await db.query(`SELECT count(*)::int AS n FROM "_prisma_migrations" WHERE "migration_name" = $1`, [MIGRATION])).rows[0].n).toBe(0);
    expect((await db.query(`SELECT "status"::text AS status FROM "Dispute" WHERE "id" = $1`, [DECIDED])).rows).toEqual([{ status: 'DECIDED' }]);
    await db.query(migrationSql(MIGRATION));
    expect(await added()).toEqual(ALL);
  });
});
