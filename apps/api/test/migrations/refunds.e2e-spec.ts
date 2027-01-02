import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migrations 20270101110000_refunds and 20270101110100_refund_notifications (story 08-07, criterion
 * 14): the rows of before are unchanged; in plain SQL the database refuses a second refund of one
 * origin, a changed amount, a refund paid in part said paid, a paid one reopened, a line above what
 * was bought; the rollbacks, run by a plain `psql -f`, refuse while one refund exists and else remove
 * everything. On a scratch database of its own (`<test db>_refunds_migration_test`), emptied by its
 * schema and built by replaying every migration before these.
 */
const MIGRATION = '20270101110000_refunds';
const NOTIFICATIONS = '20270101110100_refund_notifications';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_refunds_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000000871';
const STORE = '00000000-0000-4000-8000-000000000872';
const OTHER_STORE = '00000000-0000-4000-8000-000000000873';
const ORDER = '00000000-0000-4000-8000-000000000874';
const OTHER_ORDER = '00000000-0000-4000-8000-000000000875';
const INTENT = '00000000-0000-4000-8000-000000000876';
const LINE = '00000000-0000-4000-8000-000000000877';
const OTHER_LINE = '00000000-0000-4000-8000-000000000878';

describe(`migration ${MIGRATION}`, () => {
  const scratch = scratchUrl();
  let db: pg.Client;
  let operationId: string;

  const rows = async (sql: string) => (await db.query(sql)).rows as Record<string, unknown>[];
  const count = async (table: string) => Number((await rows(`SELECT count(*) AS n FROM "${table}"`))[0]?.n);

  const insert = async (table: string, columns: Record<string, string>) => {
    const names = Object.keys(columns).map((c) => `"${c}"`).join(', ');
    const [row] = await rows(`INSERT INTO "${table}" (${names}) VALUES (${Object.values(columns).join(', ')}) RETURNING *`);
    return row!;
  };
  const refund = async (columns: Record<string, string> = {}) => {
    const row = await insert('Refund', {
      id: 'gen_random_uuid()',
      orderId: `'${ORDER}'`,
      storeId: `'${STORE}'`,
      cause: `'DISPUTE_AGREED'`,
      originId: 'gen_random_uuid()',
      operationId: `'${operationId}'`,
      whole: 'false',
      booksXaf: '4000',
      amountXaf: '4520',
      status: `'WAITING_OWNER'`,
      reason: `'ORANGE_NUMBER'`,
      ...columns,
    });
    return { id: row.id as string, originId: row.originId as string };
  };
  const disbursement = async () =>
    (await insert('Disbursement', { id: 'gen_random_uuid()', kind: `'REFUND'`, originId: 'gen_random_uuid()', operator: `'MTN'`, msisdn: `'671731400'`, amountXaf: '4520', nextStepAt: 'now()', triesFrom: 'now()', updatedAt: 'now()' })).id as string;
  const line = (refundId: string, orderItemId: string, quantity: number) => insert('RefundItem', { refundId: `'${refundId}'`, orderItemId: `'${orderItemId}'`, quantity: String(quantity), amountXaf: '4000' });
  const notification = (kind: string) => insert('Notification', { id: 'gen_random_uuid()', userId: `'${USER}'`, kind: `'${kind}'`, refType: `'Refund'`, refId: 'gen_random_uuid()' });

  /** The rows of the tables the refunds point at. */
  const existing = async () => ({
    orders: await rows(`SELECT * FROM "Order" ORDER BY "id"`),
    lines: await rows(`SELECT * FROM "OrderItem" ORDER BY "id"`),
    operations: await rows(`SELECT * FROM "ProviderOperation" ORDER BY "id"`),
  });

  /** A rollback as the runbook would run it by mistake: a plain `psql -f`, without `ON_ERROR_STOP`. */
  function rollback(name: string): string {
    const url = new URL(scratch.url);
    const run = spawnSync('psql', ['-X', '-q', '-f', `${PRISMA_DIR}rollbacks/${name}.down.sql`], {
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
    for (const [id, slug] of [[STORE, 'page-237'], [OTHER_STORE, 'autre']]) await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${id}', '${slug}', 'Page 237', 'Bastos', now())`);
    for (const [id, ref, item] of [[ORDER, 'BNH-0101-0001', LINE], [OTHER_ORDER, 'BNH-0101-0002', OTHER_LINE]]) {
      await db.query(
        `INSERT INTO "Order" ("id", "ref", "buyerId", "storeId", "mode", "status", "booksXaf", "deliveryFeeXaf", "totalXaf", "commissionRateBps", "providerFeeBps", "buyerShareBps", "buyerFeeXaf", "shopFeeXaf", "holdExpiresAt", "idempotencyKey") VALUES ('${id}', '${ref}', '${USER}', '${STORE}', 'CUSTOMER_PICKUP', 'PENDING_PAYMENT', 8000, 0, 8000, 1000, 0, 0, 0, 800, now(), gen_random_uuid())`,
      );
      await db.query(
        `INSERT INTO "OrderItem" ("id", "orderId", "quantity", "unitPriceXaf", "title", "author", "condition", "storeName", "storeDistrict") VALUES ('${item}', '${id}', 2, 4000, 'Ville cruelle', 'Eza Boto', 'GOOD', 'Page 237', 'Bastos')`,
      );
    }
    await db.query(`INSERT INTO "PaymentIntent" ("id", "orderId", "purpose", "amountXaf", "operator", "msisdn", "updatedAt") VALUES ('${INTENT}', '${ORDER}', 'COLLECTION', 8000, 'MTN', '671731430', now())`);
    operationId = (await insert('ProviderOperation', { id: 'gen_random_uuid()', intentId: `'${INTENT}'`, kind: `'COLLECT'`, state: `'SUCCEEDED'`, idoper: `'OP-C1'`, settledAt: 'now()', orderOutcome: `'PAID'` })).id as string;
  }, 180_000);

  afterAll(async () => {
    await db?.end();
  });

  it('the rows of before are unchanged, and the refunds start empty', async () => {
    const rowsBefore = await existing();
    await db.query(migrationSql(MIGRATION));
    await db.query(migrationSql(NOTIFICATIONS));
    expect(await existing()).toEqual(rowsBefore);
    expect([await count('Refund'), await count('RefundItem')]).toEqual([0, 0]);
  });

  it('criterion 14: in plain SQL, one refund per origin, nothing of what is owed changed, nothing paid in part said paid', async () => {
    const { id, originId } = await refund();
    await expect(refund({ originId: `'${originId}'` })).rejects.toThrow(/Refund_originId_key/);
    await expect(refund({ amountXaf: '0', booksXaf: '0' })).rejects.toThrow(/Refund_amount_positive/);
    await expect(refund({ booksXaf: '4521' })).rejects.toThrow(/Refund_books_within/);
    // The shop is the order's own.
    await expect(refund({ storeId: `'${OTHER_STORE}'` })).rejects.toThrow(/Refund_orderId_storeId_fkey/);
    // A refund on its way has its disbursement; one waiting for the owner has none and says why.
    await expect(refund({ status: `'QUEUED'`, reason: 'NULL' })).rejects.toThrow(/Refund_disbursement/);
    await expect(refund({ reason: 'NULL' })).rejects.toThrow(/Refund_reason/);
    await expect(refund({ disbursementId: `'${await disbursement()}'` })).rejects.toThrow(/Refund_disbursement/);

    const set = (change: string) => db.query(`UPDATE "Refund" SET ${change} WHERE "id" = '${id}'`);
    for (const change of [`"amountXaf" = 4521`, `"booksXaf" = 3999`, `"orderId" = '${OTHER_ORDER}'`, `"storeId" = '${OTHER_STORE}'`, `"cause" = 'OWNER'`, `"originId" = gen_random_uuid()`, `"operationId" = gen_random_uuid()`, `"whole" = true`, `"createdAt" = now() - interval '1 hour'`])
      await expect(set(change)).rejects.toThrow(/Refund_frozen/);

    await set(`"status" = 'QUEUED', "reason" = NULL, "disbursementId" = '${await disbursement()}'`);
    await expect(set(`"paidXaf" = 4521`)).rejects.toThrow(/Refund_paid_within/);
    await set(`"paidXaf" = 4000`);
    await expect(set(`"paidXaf" = 3999`)).rejects.toThrow(/Refund_paid_only_grows/);
    await expect(set(`"status" = 'PAID', "settledAt" = now()`)).rejects.toThrow(/Refund_paid_in_full/);
    await expect(set(`"paidXaf" = 4520`)).rejects.toThrow(/Refund_paid_in_full/);
    await expect(set(`"settledAt" = now()`)).rejects.toThrow(/Refund_settled_when_final/);
    await set(`"status" = 'PAID', "paidXaf" = 4520, "settledAt" = now()`);
    for (const change of [`"status" = 'QUEUED', "settledAt" = NULL`, `"disbursementId" = NULL`, `"settledAt" = now() - interval '40 days'`]) await expect(set(change)).rejects.toThrow(/Refund_final/);
    // Being told about it stays possible.
    await set(`"alertedAt" = now()`);
  });

  it('criterion 14: a refunded line is one of the refund’s order, never more of it than was bought, and never changes', async () => {
    const first = await refund();
    const second = await refund();
    await expect(line(first.id, OTHER_LINE, 1)).rejects.toThrow(/RefundItem_other_order/);
    await expect(line(first.id, LINE, 3)).rejects.toThrow(/RefundItem_above_line/);
    await expect(line(first.id, LINE, 0)).rejects.toThrow(/RefundItem_quantity_positive/);
    await line(first.id, LINE, 1);
    // All the order's refunds together.
    await expect(line(second.id, LINE, 2)).rejects.toThrow(/RefundItem_above_line/);
    await line(second.id, LINE, 1);
    await expect(db.query(`UPDATE "RefundItem" SET "quantity" = 2 WHERE "refundId" = '${first.id}'`)).rejects.toThrow(/RefundItem_frozen/);
    await expect(db.query(`DELETE FROM "RefundItem" WHERE "refundId" = '${first.id}'`)).rejects.toThrow(/RefundItem_frozen/);
    await expect(db.query(`DELETE FROM "Refund" WHERE "id" = '${first.id}'`)).rejects.toThrow(/RefundItem_refundId_fkey/);
  });

  it('the rollbacks: the refunds one refuses while a refund exists, else removes all; both apply again', async () => {
    await db.query(PRISMA_MIGRATIONS_TABLE);
    for (const name of [MIGRATION, NOTIFICATIONS])
      await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES (gen_random_uuid()::text, 'stub', now(), $1, 1)`, [name]);
    const migrations = async () => (await rows(`SELECT "migration_name" FROM "_prisma_migrations" ORDER BY 1`)).map((row) => row.migration_name);
    await notification('REFUND_SENT');
    await notification('ORDER_READY');
    const rowsBefore = await existing();

    expect(rollback(NOTIFICATIONS)).toBe('');
    expect(await rows(`SELECT "kind" FROM "Notification"`)).toEqual([{ kind: 'ORDER_READY' }]);
    expect(await migrations()).toEqual([MIGRATION]);

    const held = await count('Refund');
    expect(rollback(MIGRATION)).toContain('Refund has rows');
    expect(await count('Refund')).toBe(held);
    expect(await migrations()).toEqual([MIGRATION]);

    // Only an emptied table goes: a TRUNCATE, which no application code runs.
    await db.query('TRUNCATE "RefundItem", "Refund"');
    expect(rollback(MIGRATION)).toBe('');
    expect(await rows(`SELECT to_regclass('"Refund"') AS a, to_regclass('"RefundItem"') AS b, to_regtype('"RefundCause"') AS c, to_regtype('"RefundStatus"') AS d`)).toEqual([{ a: null, b: null, c: null, d: null }]);
    expect(await rows(`SELECT count(*)::int AS n FROM pg_proc WHERE proname IN ('Refund_guard', 'RefundItem_guard')`)).toEqual([{ n: 0 }]);
    expect(await migrations()).toEqual([]);
    expect(await existing()).toEqual(rowsBefore);

    await db.query(migrationSql(MIGRATION));
    await db.query(migrationSql(NOTIFICATIONS));
    expect(await count('Refund')).toBe(0);
  });
});
