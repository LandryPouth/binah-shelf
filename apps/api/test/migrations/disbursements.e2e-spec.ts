import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261231220000_disbursements (story 08-14, criteria 3, 19 and 20): the rows of before are
 * unchanged; in plain SQL the database refuses every way of sending more than a disbursement's total,
 * or of changing what was asked; the rollback, run by a plain `psql -f`, refuses while one
 * disbursement exists and else removes everything. On a scratch database of its own
 * (`<test db>_disbursements_migration_test`), emptied by its schema and built by replaying every
 * migration before this one.
 */
const MIGRATION = '20261231220000_disbursements';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) => readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
const ROLLBACK = `${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`;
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_disbursements_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000000841';
const STORE = '00000000-0000-4000-8000-000000000842';
const ORDER = '00000000-0000-4000-8000-000000000843';
const INTENT = '00000000-0000-4000-8000-000000000844';

describe(`migration ${MIGRATION}`, () => {
  const scratch = scratchUrl();
  let db: pg.Client;

  const rows = async (sql: string) => (await db.query(sql)).rows as Record<string, unknown>[];
  const count = async (table: string) => Number((await rows(`SELECT count(*) AS n FROM "${table}"`))[0]?.n);

  const disbursement = async (values: { amount?: number; msisdn?: string; origin?: string; retryOf?: string; kind?: string } = {}) => {
    const { amount = 14_000, msisdn = '671731400', origin = 'gen_random_uuid()', retryOf, kind = 'SHOP' } = values;
    const [row] = await rows(
      `INSERT INTO "Disbursement" ("id", "kind", "originId", "retryOfId", "operator", "msisdn", "amountXaf", "nextStepAt", "triesFrom", "updatedAt")
       VALUES (gen_random_uuid(), '${kind}', ${origin === 'gen_random_uuid()' ? origin : `'${origin}'`}, ${retryOf ? `'${retryOf}'` : 'NULL'}, 'MTN', '${msisdn}', ${amount}, now(), now(), now()) RETURNING "id", "originId"`,
    );
    return row as { id: string; originId: string };
  };

  const operation = async (columns: Record<string, string>) => {
    const all = { id: 'gen_random_uuid()', ...columns };
    const [row] = await rows(`INSERT INTO "ProviderOperation" (${Object.keys(all).map((c) => `"${c}"`).join(', ')}) VALUES (${Object.values(all).join(', ')}) RETURNING "id"`);
    return row!.id as string;
  };
  const payout = (disbursementId: string, state: string, amount: number, more: Record<string, string> = {}) =>
    operation({
      disbursementId: `'${disbursementId}'`,
      kind: `'DISBURSE'`,
      state: `'${state}'`,
      amountXaf: String(amount),
      ...(state === 'SUCCEEDED' || state === 'CANCELLED' ? { settledAt: 'now()' } : {}),
      ...(state === 'SUCCEEDED' || state === 'ACCEPTED' || state === 'PENDING' ? { idoper: `'OP-' || gen_random_uuid()` } : {}),
      ...more,
    });

  /** The constraints and indexes of the two tables of before, by name and definition. */
  const shape = async () => ({
    constraints: await rows(
      `SELECT conname AS name, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid IN ('"PaymentIntent"'::regclass, '"ProviderOperation"'::regclass) ORDER BY 1`,
    ),
    indexes: await rows(`SELECT indexname AS name, indexdef AS def FROM pg_indexes WHERE tablename IN ('PaymentIntent', 'ProviderOperation') ORDER BY 1`),
  });
  const collections = () => rows(`SELECT "id", "intentId", "kind", "state", "idoper", "raw", "nextPollAt", "attempts", "createdAt", "settledAt", "orderOutcome" FROM "ProviderOperation" WHERE "intentId" IS NOT NULL ORDER BY "createdAt", "id"`);

  /** The rollback as the runbook would run it by mistake: a plain `psql -f`, without `ON_ERROR_STOP`. */
  function rollback(): string {
    const url = new URL(scratch.url);
    const run = spawnSync('psql', ['-X', '-q', '-f', ROLLBACK], {
      encoding: 'utf8',
      // In the environment, never on the command line: the password would show in a process list.
      env: {
        ...process.env,
        PGHOST: url.hostname,
        PGPORT: url.port || '5432',
        PGUSER: decodeURIComponent(url.username),
        PGPASSWORD: decodeURIComponent(url.password),
        PGDATABASE: scratch.name,
      },
    });
    if (run.error) throw run.error;
    return run.stderr;
  }

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: scratch.admin });
    await admin.connect();
    try {
      const there = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [scratch.name]);
      if (there.rowCount === 0) await admin.query(`CREATE DATABASE "${scratch.name}"`);
    } finally {
      await admin.end();
    }
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${USER}', 'Aïcha', 'aicha@example.test', now())`);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`);
    await db.query(
      `INSERT INTO "Order" ("id", "ref", "buyerId", "storeId", "mode", "status", "booksXaf", "deliveryFeeXaf", "totalXaf", "commissionRateBps", "providerFeeBps", "buyerShareBps", "buyerFeeXaf", "shopFeeXaf", "holdExpiresAt", "idempotencyKey") VALUES ('${ORDER}', 'BNH-3112-0001', '${USER}', '${STORE}', 'CUSTOMER_PICKUP', 'PENDING_PAYMENT', 14000, 0, 14000, 1000, 0, 0, 0, 1400, now(), gen_random_uuid())`,
    );
    await db.query(`INSERT INTO "PaymentIntent" ("id", "orderId", "purpose", "amountXaf", "operator", "msisdn", "updatedAt") VALUES ('${INTENT}', '${ORDER}', 'COLLECTION', 14000, 'MTN', '671731430', now())`);
    const collect = { intentId: `'${INTENT}'`, kind: `'COLLECT'` };
    await operation({ ...collect, state: `'CANCELLED'`, settledAt: 'now()', raw: `'{"kind":"duplicate"}'` });
    await operation({ ...collect, state: `'SUCCEEDED'`, idoper: `'OP-C1'`, settledAt: 'now()', orderOutcome: `'PAID'` });
  }, 180_000);

  afterAll(async () => {
    await db?.end();
  });

  it('criterion 19: the rows, constraints and indexes of before are unchanged and valid', async () => {
    const [shapeBefore, rowsBefore] = [await shape(), await collections()];
    await db.query(migrationSql(MIGRATION));
    const shapeAfter = await shape();
    for (const part of ['constraints', 'indexes'] as const) expect(shapeAfter[part]).toEqual(expect.arrayContaining(shapeBefore[part]));
    expect(await collections()).toEqual(rowsBefore);
    expect(await rows(`SELECT "disbursementId", "amountXaf" FROM "ProviderOperation"`)).toEqual([
      { disbursementId: null, amountXaf: null },
      { disbursementId: null, amountXaf: null },
    ]);
    // A collection is written as before: no trigger, no amount.
    await operation({ intentId: `'${INTENT}'`, kind: `'COLLECT'`, state: `'CANCELLED'`, settledAt: 'now()' });
    // The gate is there, open, and alone.
    expect(await rows(`SELECT "stoppedAt", "stopCode", "alertedAt" FROM "MoneyOutGate"`)).toEqual([{ stoppedAt: null, stopCode: null, alertedAt: null }]);
    await expect(db.query(`INSERT INTO "MoneyOutGate" ("id", "updatedAt") VALUES (gen_random_uuid(), now())`)).rejects.toThrow(/MoneyOutGate_single/);
    await expect(db.query(`UPDATE "MoneyOutGate" SET "stoppedAt" = now()`)).rejects.toThrow(/MoneyOutGate_stop/);
  });

  it('with a mismatch nobody answered, nothing is final and no operation is added', async () => {
    const { id } = await disbursement();
    const set = (value: string, on = id) => db.query(`UPDATE "Disbursement" SET "mismatch" = ${value} WHERE "id" = '${on}'`);
    await expect(set(`'671731499'`)).rejects.toThrow(/Disbursement_mismatch_field/);
    await payout(id, 'SUCCEEDED', 14_000);
    await set(`'amount'`);
    const paid = `UPDATE "Disbursement" SET "status" = 'SUCCEEDED', "settledAt" = now() WHERE "id" = '${id}'`;
    await expect(db.query(paid)).rejects.toThrow(/Disbursement_mismatch\b/);
    await expect(db.query(`UPDATE "Disbursement" SET "status" = 'FAILED', "reason" = 'REFUSED', "settledAt" = now() WHERE "id" = '${id}'`)).rejects.toThrow(/Disbursement_mismatch\b/);
    const other = await disbursement();
    await set(`'recipient'`, other.id);
    await expect(payout(other.id, 'SENDING', 1_000)).rejects.toThrow(/ProviderOperation_payout_after_mismatch/);
    // The owner's answer clears it.
    await set('NULL');
    await db.query(paid);
  });

  it('criteria 3 and 19: in plain SQL, nothing above the total, nothing asked twice, nothing changed', async () => {
    for (const amount of [0, -1, 500_001]) await expect(disbursement({ amount })).rejects.toThrow(/Disbursement_amount_range/);
    for (const msisdn of ['67173140', '+237671731400', '222000000']) await expect(disbursement({ msisdn })).rejects.toThrow(/Disbursement_msisdn_shape/);
    await disbursement({ amount: 1 });
    await disbursement({ amount: 500_000 });
    const { id, originId } = await disbursement();
    await expect(disbursement({ origin: originId })).rejects.toThrow(/Disbursement_once_per_origin/);

    // One parent, of the operation's kind, and a payout says its amount.
    const none = { kind: `'DISBURSE'`, state: `'SENDING'` };
    await expect(operation({ ...none, intentId: `'${INTENT}'`, disbursementId: `'${id}'`, amountXaf: '14000' })).rejects.toThrow(/ProviderOperation_(one_parent|parent_of_kind)/);
    await expect(operation(none)).rejects.toThrow(/ProviderOperation_(one_parent|parent_of_kind)/);
    await expect(operation({ kind: `'COLLECT'`, state: `'SENDING'` })).rejects.toThrow(/ProviderOperation_(one_parent|parent_of_kind)/);
    await expect(operation({ disbursementId: `'${id}'`, kind: `'COLLECT'`, state: `'SENDING'`, amountXaf: '14000' })).rejects.toThrow(/ProviderOperation_parent_of_kind/);
    await expect(operation({ intentId: `'${INTENT}'`, kind: `'DISBURSE'`, state: `'CANCELLED'`, settledAt: 'now()' })).rejects.toThrow(/ProviderOperation_parent_of_kind/);
    await expect(operation({ ...none, disbursementId: `'${id}'` })).rejects.toThrow(/ProviderOperation_payout_amount/);
    await expect(operation({ intentId: `'${INTENT}'`, kind: `'COLLECT'`, state: `'CANCELLED'`, settledAt: 'now()', amountXaf: '5' })).rejects.toThrow(/ProviderOperation_payout_amount/);
    await expect(payout(id, 'SENDING', 0)).rejects.toThrow(/ProviderOperation_payout_amount/);

    // Never a second one while one is open, unknown or under review.
    await expect(payout(id, 'SENDING', 14_001)).rejects.toThrow(/ProviderOperation_payout_above_total/);
    const first = await payout(id, 'SENDING', 10_000);
    for (const [held, next] of [['SENDING', 'SENDING'], ['ACCEPTED', 'UNKNOWN'], ['PENDING', 'SENDING'], ['UNKNOWN', 'SENDING'], ['REQUIRES_REVIEW', 'ACCEPTED']]) {
      await db.query(`UPDATE "ProviderOperation" SET "state" = '${held}', "idoper" = 'OP-FIRST' WHERE "id" = '${first}'`);
      await expect(payout(id, next!, 1_000)).rejects.toThrow(/ProviderOperation_one_open_payout/);
    }

    // What is asked and not cancelled never passes the total.
    await db.query(`UPDATE "ProviderOperation" SET "state" = 'SUCCEEDED', "settledAt" = now() WHERE "id" = '${first}'`);
    await expect(payout(id, 'SENDING', 4_001)).rejects.toThrow(/ProviderOperation_payout_above_total/);
    await payout(id, 'CANCELLED', 4_000);
    await payout(id, 'SUCCEEDED', 3_999);

    // A final operation never moves again; an amount or a parent never changes.
    for (const state of ['SENDING', 'CANCELLED', 'UNKNOWN']) await expect(db.query(`UPDATE "ProviderOperation" SET "state" = '${state}' WHERE "id" = '${first}'`)).rejects.toThrow(/ProviderOperation_payout_frozen/);
    await expect(db.query(`UPDATE "ProviderOperation" SET "amountXaf" = 9999 WHERE "id" = '${first}'`)).rejects.toThrow(/ProviderOperation_payout_frozen/);
    const other = await disbursement();
    await expect(db.query(`UPDATE "ProviderOperation" SET "disbursementId" = '${other.id}' WHERE "id" = '${first}'`)).rejects.toThrow(/ProviderOperation_payout_frozen/);

    // What was asked never changes.
    for (const change of [`"amountXaf" = 13999`, `"msisdn" = '671731499'`, `"operator" = 'ORANGE'`, `"kind" = 'REFUND'`, `"originId" = gen_random_uuid()`, `"retryOfId" = '${other.id}'`, `"createdAt" = now() - interval '1 hour'`])
      await expect(db.query(`UPDATE "Disbursement" SET ${change} WHERE "id" = '${id}'`)).rejects.toThrow(/Disbursement_frozen/);
    await expect(db.query(`UPDATE "Disbursement" SET "msisdn" = '*******00' WHERE "id" = '${id}'`)).rejects.toThrow(/Disbursement_masked_when_settled/);

    // Paid only in full: 13 999 of 14 000 are paid here.
    const paid = `UPDATE "Disbursement" SET "status" = 'SUCCEEDED', "settledAt" = now() WHERE "id" = '${id}'`;
    await expect(db.query(paid)).rejects.toThrow(/Disbursement_not_paid_in_full/);
    await expect(db.query(`UPDATE "Disbursement" SET "status" = 'FAILED' WHERE "id" = '${id}'`)).rejects.toThrow(/Disbursement_(reason|settled_when_final)/);
    await expect(db.query(`UPDATE "Disbursement" SET "status" = 'HELD' WHERE "id" = '${id}'`)).rejects.toThrow(/Disbursement_reason/);
    const last = await payout(id, 'SENDING', 1);
    // Never final while an operation is open.
    await expect(db.query(`UPDATE "Disbursement" SET "status" = 'FAILED', "reason" = 'REFUSED', "settledAt" = now() WHERE "id" = '${id}'`)).rejects.toThrow(/Disbursement_open_operation/);
    await db.query(`UPDATE "ProviderOperation" SET "state" = 'SUCCEEDED', "idoper" = 'OP-LAST', "settledAt" = now() WHERE "id" = '${last}'`);
    await db.query(paid);
    for (const change of [`"status" = 'QUEUED', "settledAt" = NULL`, `"status" = 'FAILED', "reason" = 'REFUSED'`])
      await expect(db.query(`UPDATE "Disbursement" SET ${change} WHERE "id" = '${id}'`)).rejects.toThrow(/Disbursement_final/);
    // Masked to its last two digits, once settled, and nothing else.
    await expect(db.query(`UPDATE "Disbursement" SET "msisdn" = '*******99' WHERE "id" = '${id}'`)).rejects.toThrow(/Disbursement_frozen/);
    await db.query(`UPDATE "Disbursement" SET "msisdn" = '*******00' WHERE "id" = '${id}'`);
    await expect(db.query(`UPDATE "Disbursement" SET "msisdn" = '671731400' WHERE "id" = '${id}'`)).rejects.toThrow(/Disbursement_frozen/);
  });

  it('criterion 20: the rollback refuses while one disbursement exists, else removes all; the migration applies again', async () => {
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES (gen_random_uuid()::text, 'stub', now(), $1, 1)`, [MIGRATION]);
    await db.query(`DELETE FROM "ProviderOperation" WHERE "disbursementId" IS NOT NULL`);
    await db.query(`DELETE FROM "Disbursement" WHERE "id" NOT IN (SELECT "id" FROM "Disbursement" LIMIT 1)`);
    const [shapeBefore, rowsBefore] = [await shape(), await collections()];

    expect(rollback()).toContain('Disbursement has rows');
    expect(await count('Disbursement')).toBe(1);
    expect(await count('_prisma_migrations')).toBe(1);
    expect(await shape()).toEqual(shapeBefore);
    expect((await rows(`SELECT count(*)::int AS n FROM pg_trigger WHERE NOT tgisinternal AND tgname LIKE '%payout%' OR tgname = 'Disbursement_guard'`))[0]?.n).toBe(3);

    await db.query(`DELETE FROM "Disbursement"`);
    expect(rollback()).toBe('');
    expect(await rows(`SELECT to_regclass('"Disbursement"') AS a, to_regclass('"MoneyOutGate"') AS b, to_regtype('"DisbursementKind"') AS c, to_regtype('"DisbursementStatus"') AS d`)).toEqual([{ a: null, b: null, c: null, d: null }]);
    expect(await rows(`SELECT column_name FROM information_schema.columns WHERE table_name = 'ProviderOperation' AND column_name IN ('disbursementId', 'amountXaf')`)).toEqual([]);
    expect(await rows(`SELECT is_nullable FROM information_schema.columns WHERE table_name = 'ProviderOperation' AND column_name = 'intentId'`)).toEqual([{ is_nullable: 'NO' }]);
    expect(await rows(`SELECT count(*)::int AS n FROM pg_proc WHERE proname IN ('ProviderOperation_payout_guard', 'Disbursement_guard')`)).toEqual([{ n: 0 }]);
    expect(await count('_prisma_migrations')).toBe(0);
    expect(await collections()).toEqual(rowsBefore);

    await db.query(migrationSql(MIGRATION));
    expect(await count('MoneyOutGate')).toBe(1);
  });
});
