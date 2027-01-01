import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261231230000_ledger (story 08-04): the ledger's two tables and the escrow's work list.
 * The database refuses to change or delete a line, or to keep an entry that does not balance, whoever
 * writes (here: plain SQL, as the API's own role); it also ties an order's two fees to its rates. It
 * books nothing for payments received before it. The rollback refuses once money is recorded. On a
 * scratch database of its own (`<test db>_ledger_migration_test`), built by replaying every migration
 * before it, with orders written before 08-03 filled its columns.
 *
 * It is built twice. At this story's own version: what the migration does to old orders, and its
 * rollback. Then with every later migration too: the guards, so that a migration that replaces their
 * function is judged by the same tests (spec.md of 08-04, « What each entry may write »).
 */
const MIGRATION = '20261231230000_ledger';
const FEES_MIGRATION = '20261231120000_order_service_fees';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) => readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
const rollbackSql = (name: string) => readFileSync(`${PRISMA_DIR}rollbacks/${name}.down.sql`, 'utf8');
const all = readdirSync(`${PRISMA_DIR}migrations`, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const before = all.filter((name) => name < MIGRATION);
const after = all.filter((name) => name > MIGRATION);

const PRISMA_MIGRATIONS_TABLE = `CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
  "id" VARCHAR(36) PRIMARY KEY, "checksum" VARCHAR(64) NOT NULL, "finished_at" TIMESTAMPTZ,
  "migration_name" VARCHAR(255) NOT NULL, "logs" TEXT, "rolled_back_at" TIMESTAMPTZ,
  "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(), "applied_steps_count" INTEGER NOT NULL DEFAULT 0)`;

function scratchUrl(): { url: string; admin: string; name: string } {
  const url = new URL(testDatabaseUrl());
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_ledger_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000000841';
const STORE = '00000000-0000-4000-8000-000000000842';
/** A second shop, which none of these orders is of. */
const OTHER_STORE = '00000000-0000-4000-8000-000000000846';
const ORDER = '00000000-0000-4000-8000-000000000843';
/** An order paid before this migration, its collection succeeded: the migration books nothing for it. */
const PAID_ORDER = '00000000-0000-4000-8000-000000000844';
const PAID_OPERATION = '00000000-0000-4000-8000-000000000845';

/** Orders of before 08-03 (books, delivery, copied rate), as its backfill meets them: half francs and an int overflow included. */
const OLD_ORDERS = [
  [11_800, 2_000, 1000],
  [4_995, 0, null],
  [4_994, 500, null],
  [13_005, 0, 800],
  [3_000_000, 0, null],
] as const;

type Line = { account: string; amount: number | string; orderId?: string | null; storeId?: string | null };

/** Cash in, held for the order and its shop: the lines of a paid collection. */
const held = (amount: number, orderId = ORDER, storeId = STORE): Line[] => [
  { account: 'PROVIDER_CASH', amount },
  { account: 'ESCROW_HELD', amount: -amount, orderId, storeId },
];

type Side = 'debit' | 'credit';

/**
 * What each entry may write, by hand from the specs of the epic (08-04's Numbers, 08-06, 08-07, 08-09,
 * 08-13): never read from the SQL. Any other kind, account or side must be refused.
 */
const PLANNED: Record<string, Record<Side, string[]>> = {
  // L1 to L4.
  COLLECTION: { debit: ['PROVIDER_CASH'], credit: ['ESCROW_HELD', 'SUSPENSE'] },
  // 08-13: L5 to L8, L11, L13.
  ESCROW_RELEASE: { debit: ['ESCROW_HELD'], credit: ['SHOP_AVAILABLE', 'PLATFORM_REVENUE'] },
  // 08-06: L14, and its reverse on a failure.
  PAYOUT_QUEUED: { debit: ['SHOP_AVAILABLE'], credit: ['PAYOUT_IN_FLIGHT'] },
  PAYOUT_SETTLED: { debit: ['PAYOUT_IN_FLIGHT'], credit: ['PROVIDER_CASH'] },
  PAYOUT_RETURNED: { debit: ['PAYOUT_IN_FLIGHT'], credit: ['SHOP_AVAILABLE'] },
  // 08-07: held (L9, L12), set aside, or after the release; then sent (L10).
  REFUND_OWED: { debit: ['ESCROW_HELD', 'SUSPENSE', 'SHOP_AVAILABLE', 'PLATFORM_REVENUE'], credit: ['REFUNDS_PENDING'] },
  REFUND_SETTLED: { debit: ['REFUNDS_PENDING'], credit: ['PROVIDER_CASH'] },
  // 08-09: L15 and a withdrawal, typed by the owner, so each with its reverse.
  PROVIDER_FEE: { debit: ['PROVIDER_FEES', 'PROVIDER_CASH'], credit: ['PROVIDER_CASH', 'PROVIDER_FEES'] },
  OWNER_WITHDRAWAL: { debit: ['OWNER_WITHDRAWN', 'PROVIDER_CASH'], credit: ['PROVIDER_CASH', 'OWNER_WITHDRAWN'] },
};

/** The refusal of a line that is not in the list. */
const notPlanned = (side: Side, account: string, kind: string) => new RegExp(`A ${side} of ledger account ${account} does not belong to an entry ${kind}$`);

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

  async function connect(): Promise<pg.Client> {
    const client = new pg.Client({ connectionString: scratch.url });
    await client.connect();
    return client;
  }

  async function inTransaction(client: pg.Client, work: () => Promise<unknown>): Promise<void> {
    await client.query('BEGIN');
    try {
      await work();
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  }

  const insertLine = (transactionId: string, line: Line, client: pg.Client = db) =>
    client.query(`INSERT INTO "LedgerEntry" ("id", "transactionId", "account", "amountXaf", "orderId", "storeId") VALUES (gen_random_uuid(), $1, $2::"LedgerAccount", $3, $4, $5)`, [
      transactionId,
      line.account,
      line.amount,
      line.orderId ?? null,
      line.storeId ?? null,
    ]);

  const insertTransaction = (lineCount: number, id: string = randomUUID(), originId: string = randomUUID(), client: pg.Client = db, kind = 'COLLECTION') =>
    client.query(`INSERT INTO "LedgerTransaction" ("id", "originKind", "originId", "lineCount") VALUES ($1, $4::"LedgerOriginKind", $2, $3)`, [id, originId, lineCount, kind]);

  /** A whole entry written by hand, without `post`, committed; `lineCount` as declared unless the lines say it. */
  async function book(lines: Line[], lineCount = lines.length, origin: { kind?: string; id?: string } = {}): Promise<string> {
    const id = randomUUID();
    await inTransaction(db, async () => {
      await insertTransaction(lineCount, id, origin.id ?? randomUUID(), db, origin.kind);
      for (const line of lines) await insertLine(id, line);
    });
    return id;
  }

  /** A payout's three entries (08-06), all under its disbursement: queued, confirmed, returned. */
  const inFlight = (amount: number, storeId: string): Line => ({ account: 'PAYOUT_IN_FLIGHT', amount, storeId });
  const queuedLines = (amount: number, storeId = OTHER_STORE): Line[] => [{ account: 'SHOP_AVAILABLE', amount, storeId }, inFlight(-amount, storeId)];
  const settledLines = (amount: number, storeId = OTHER_STORE): Line[] => [inFlight(amount, storeId), { account: 'PROVIDER_CASH', amount: -amount }];
  const returnedLines = (amount: number, storeId = OTHER_STORE): Line[] => [inFlight(amount, storeId), { account: 'SHOP_AVAILABLE', amount: -amount, storeId }];
  const queued = (id: string, amount: number, storeId?: string) => book(queuedLines(amount, storeId), 2, { kind: 'PAYOUT_QUEUED', id });
  const settled = (id: string, amount: number, storeId?: string) => book(settledLines(amount, storeId), 2, { kind: 'PAYOUT_SETTLED', id });
  const returned = (id: string, amount: number, storeId?: string) => book(returnedLines(amount, storeId), 2, { kind: 'PAYOUT_RETURNED', id });
  /** An order's held money released: `share` to its shop, the rest to our revenue. */
  const releaseLines = (order: string, storeId: string, amount: number, share = amount): Line[] => [
    { account: 'ESCROW_HELD', amount, orderId: order, storeId },
    { account: 'SHOP_AVAILABLE', amount: -share, storeId },
    ...(share < amount ? [{ account: 'PLATFORM_REVENUE', amount: share - amount }] : []),
  ];
  const released = (order: string, storeId: string, amount: number, share?: number) => {
    const lines = releaseLines(order, storeId, amount, share);
    return book(lines, lines.length, { kind: 'ESCROW_RELEASE', id: order });
  };
  /** A shop earns `amount`: an order of its own, paid then released. What a payout may then queue. */
  async function earned(storeId: string, amount: number): Promise<string> {
    const order = await newOrder(storeId);
    await book(held(amount, order, storeId));
    await released(order, storeId, amount);
    return order;
  }
  /** A shop of one test, so its balances are that test's alone. */
  async function newStore(): Promise<string> {
    const id = randomUUID();
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ($1::uuid, 'shop-' || $1::text, 'Shop', 'Bastos', now())`, [id]);
    return id;
  }
  /** An order of 1 000 F of books (10 %), of `storeId`. */
  let orders = 500;
  async function newOrder(storeId = STORE): Promise<string> {
    const id = randomUUID();
    await insertOrder(id, `BNH-3112-0${++orders}`, 1_000, 0, [1000, 0], [100, 0], storeId);
    return id;
  }
  /** The balance of `account` for one order or shop, as stored (debit +, credit −). */
  const balance = async (account: string, key: 'orderId' | 'storeId', id: string) =>
    (await db.query(`SELECT COALESCE(sum("amountXaf"), 0)::int AS s FROM "LedgerEntry" WHERE "account" = $1::"LedgerAccount" AND "${key}" = $2`, [account, id])).rows[0].s as number;

  /**
   * Two sessions each write one entry, then run the checks of their commit: the first commits while
   * the second is at its own. Answers how the second ended and whether it was seen waiting.
   */
  async function race(entries: [{ kind: string; originId?: string; lines: Line[] }, { kind: string; originId?: string; lines: Line[] }], isolation = 'READ COMMITTED') {
    const sessions = [await connect(), await connect()] as const;
    try {
      for (const [i, client] of sessions.entries()) {
        const { kind, originId, lines } = entries[i]!;
        const id = randomUUID();
        await client.query(`BEGIN ISOLATION LEVEL ${isolation}`);
        await insertTransaction(lines.length, id, originId ?? randomUUID(), client, kind);
        for (const line of lines) await insertLine(id, line, client);
      }
      const [first, second] = sessions;
      await first.query('SET CONSTRAINTS ALL IMMEDIATE');
      let refusal = '';
      const late = second
        .query('SET CONSTRAINTS ALL IMMEDIATE')
        .then(() => second.query('COMMIT'))
        .catch((error: Error) => {
          refusal = error.message;
        });
      const waited = await waitsForLock(late);
      await first.query('COMMIT');
      await late;
      return { refusal, waited };
    } finally {
      for (const client of sessions) await client.end();
    }
  }

  /** Whether `work`, started while another session holds what it needs, is seen waiting for a lock before it ends. */
  async function waitsForLock(work: Promise<unknown>): Promise<boolean> {
    let ended = false;
    void work.then(
      () => (ended = true),
      () => (ended = true),
    );
    const deadline = Date.now() + 10_000;
    while (!ended && Date.now() < deadline) {
      const waiting = await db.query(`SELECT 1 FROM pg_stat_activity WHERE "datname" = current_database() AND cardinality(pg_blocking_pids("pid")) > 0`);
      if (waiting.rowCount) return true;
    }
    return false;
  }

  /** Every row of the three tables: what a refused write must leave as it found it. */
  const contents = async () => ({
    transactions: (await db.query(`SELECT "id", "originId", "lineCount" FROM "LedgerTransaction" ORDER BY "id"`)).rows,
    entries: (await db.query(`SELECT "id", "transactionId", "account"::text AS "account", "amountXaf"::text AS "amountXaf", "orderId", "storeId" FROM "LedgerEntry" ORDER BY "id"`)).rows,
    escrows: (await db.query(`SELECT * FROM "OrderEscrow" ORDER BY "orderId"`)).rows,
  });

  const insertOrder = (id: string, ref: string, books: number, delivery: number, rates: [number, number], fees: [number, number], storeId = STORE) =>
    db.query(
      `INSERT INTO "Order" ("id", "ref", "buyerId", "storeId", "mode", "status", "booksXaf", "deliveryFeeXaf", "totalXaf", "holdExpiresAt", "idempotencyKey", "commissionRateBps", "providerFeeBps", "buyerShareBps", "buyerFeeXaf", "shopFeeXaf")
       VALUES ($1, $2, '${USER}', $10, 'CUSTOMER_PICKUP', 'PENDING_PAYMENT', $3, $4, $5, now(), gen_random_uuid(), $6, $7, 10000, $8, $9)`,
      [id, ref, books, delivery, books + delivery + fees[0], rates[0], rates[1], fees[0], fees[1], storeId],
    );

  const recordApplied = async () => {
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(`DELETE FROM "_prisma_migrations"`);
    await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES (gen_random_uuid()::text, 'stub', now(), $1, 1)`, [MIGRATION]);
  };

  /** What the migration adds, as the catalogue of the database names it. */
  const objects = async () => ({
    tables: (await db.query(`SELECT "table_name" AS n FROM information_schema.tables WHERE "table_name" IN ('LedgerTransaction', 'LedgerEntry', 'OrderEscrow') ORDER BY 1`)).rows.map((r) => r.n),
    functions: (await db.query(`SELECT "proname" AS n FROM pg_proc WHERE "proname" LIKE 'binah\\_ledger%' ORDER BY 1`)).rows.map((r) => r.n),
    types: (await db.query(`SELECT "typname" AS n FROM pg_type WHERE "typname" IN ('LedgerAccount', 'LedgerOriginKind', 'EscrowClosing') ORDER BY 1`)).rows.map((r) => r.n),
    feeCheck: (await db.query(`SELECT count(*)::int AS n FROM pg_constraint WHERE "conname" = 'Order_fees_match_rates'`)).rows[0].n,
    shopKey: (await db.query(`SELECT count(*)::int AS n FROM pg_indexes WHERE "indexname" = 'Order_id_storeId_key'`)).rows[0].n,
  });
  const PRESENT = {
    tables: ['LedgerEntry', 'LedgerTransaction', 'OrderEscrow'],
    functions: ['binah_ledger_check_transaction', 'binah_ledger_forbid_change'],
    types: ['EscrowClosing', 'LedgerAccount', 'LedgerOriginKind'],
    feeCheck: 1,
    shopKey: 1,
  };
  const ABSENT = { tables: [], functions: [], types: [], feeCheck: 0, shopKey: 0 };

  /** The rollback file through `psql`, as an operator runs it: what it said and how it ended. */
  const psql = (flags: string[]) => {
    const url = new URL(scratch.url);
    // The connection by the environment: no password on a command line, none in a failure's message.
    const env = { ...process.env, PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: scratch.name };
    const run = spawnSync('psql', ['-X', ...flags, '-f', `${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`], { env, encoding: 'utf8' });
    if (run.error) throw run.error;
    return { status: run.status, output: `${run.stdout}${run.stderr}` };
  };

  /**
   * A fresh scratch database: every migration up to this story's, with orders written before 08-03
   * filled its columns, then the migrations `later`.
   */
  async function build(later: string[] = []): Promise<void> {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = await connect();
    for (const name of before.filter((n) => n < FEES_MIGRATION)) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${USER}', 'Aïcha', 'aicha@example.test', now())`);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now()), ('${OTHER_STORE}', 'feuillets', 'Feuillets', 'Mvan', now())`);
    for (const [i, [books, delivery, rate]] of OLD_ORDERS.entries()) {
      await db.query(
        `INSERT INTO "Order" ("id", "ref", "buyerId", "storeId", "mode", "status", "booksXaf", "deliveryFeeXaf", "totalXaf", "holdExpiresAt", "idempotencyKey", "commissionRateBps")
         VALUES ($1, $2, '${USER}', '${STORE}', 'CUSTOMER_PICKUP', 'PAID', ${books}, ${delivery}, ${books + delivery}, now(), gen_random_uuid(), $3)`,
        [i === 0 ? PAID_ORDER : randomUUID(), `BNH-3112-000${i + 1}`, rate],
      );
    }
    await db.query(`INSERT INTO "PaymentIntent" ("id", "orderId", "purpose", "amountXaf", "operator", "msisdn", "status", "updatedAt") VALUES ($1, '${PAID_ORDER}', 'COLLECTION', 13800, 'MTN', '671731430', 'SUCCEEDED', now())`, [PAID_OPERATION]);
    await db.query(`INSERT INTO "ProviderOperation" ("id", "intentId", "kind", "state", "idoper", "settledAt", "orderOutcome") VALUES ('${PAID_OPERATION}', $1, 'COLLECT', 'SUCCEEDED', 'OP-BEFORE', now(), 'PAID')`, [PAID_OPERATION]);
    for (const name of before.filter((n) => n >= FEES_MIGRATION)) await db.query(migrationSql(name));
    await db.query(migrationSql(MIGRATION));
    for (const name of later) await db.query(migrationSql(name));
  }

  /** The escrow's row of `ORDER` (15 690 F), with the collection it names. */
  async function escrowOfOrder(): Promise<void> {
    const intentId = randomUUID();
    const operationId = randomUUID();
    await db.query(`INSERT INTO "PaymentIntent" ("id", "orderId", "purpose", "amountXaf", "operator", "msisdn", "updatedAt") VALUES ($1, '${ORDER}', 'COLLECTION', 15690, 'MTN', '671731430', now())`, [intentId]);
    await db.query(`INSERT INTO "ProviderOperation" ("id", "intentId", "kind", "state", "idoper", "settledAt", "orderOutcome") VALUES ($1, $2, 'COLLECT', 'SUCCEEDED', 'OP-1', now(), 'PAID')`, [operationId, intentId]);
    await db.query(`INSERT INTO "OrderEscrow" ("orderId", "storeId", "operationId", "heldAt") VALUES ('${ORDER}', '${STORE}', $1, now())`, [operationId]);
  }

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  describe('at this story’s own version, over the orders of before', () => {
    beforeAll(() => build(), 120_000);

    it('applies over the orders 08-03 filled, and books nothing for a payment received before it', async () => {
      expect((await db.query(`SELECT count(*)::int AS n FROM "Order"`)).rows[0].n).toBe(OLD_ORDERS.length);
      expect(await contents()).toEqual({ transactions: [], entries: [], escrows: [] });
      expect(await objects()).toEqual(PRESENT);
    });

    it('AC 13: on empty tables a plain « psql -f » removes everything, and the migration applies again', async () => {
      await recordApplied();
      const run = psql([]);
      expect(run.output).not.toMatch(/ERROR/);
      expect(await objects()).toEqual(ABSENT);
      expect((await db.query(`SELECT count(*)::int AS n FROM "_prisma_migrations"`)).rows[0].n).toBe(0);
      expect((await db.query(`SELECT count(*)::int AS n FROM "Order"`)).rows[0].n).toBe(OLD_ORDERS.length);
      await db.query(migrationSql(MIGRATION));
      expect(await objects()).toEqual(PRESENT);
    });

    it('AC 13: once the escrow has a row, the rollback refuses and changes nothing', async () => {
      // N1 of 08-03, paid and held.
      await insertOrder(ORDER, 'BNH-3112-0100', 13_000, 1_000, [1000, 300], [1_690, 0]);
      await escrowOfOrder();
      await recordApplied();
      const kept = await contents();
      expect(psql([]).output).toMatch(/Rollback refused/);
      expect(await objects()).toEqual(PRESENT);
      expect(await contents()).toEqual(kept);
      expect((await db.query(`SELECT count(*)::int AS n FROM "_prisma_migrations"`)).rows[0].n).toBe(1);
    });

    it('AC 13: with entries, the rollback refuses however psql is called, and changes nothing', async () => {
      await book(held(15_690));
      await db.query(`DELETE FROM "OrderEscrow"`);
      await recordApplied();
      const kept = await contents();
      expect(kept.entries.length).toBeGreaterThan(0);
      expect(psql([]).output).toMatch(/Rollback refused/);
      const runbook = psql(['-v', 'ON_ERROR_STOP=1', '-1']);
      expect(runbook.output).toMatch(/Rollback refused/);
      expect(runbook.status).not.toBe(0);
      expect(await objects()).toEqual(PRESENT);
      expect(await contents()).toEqual(kept);
      expect((await db.query(`SELECT count(*)::int AS n FROM "_prisma_migrations"`)).rows[0].n).toBe(1);
    });

    it('the file is run as it is by Prisma: it sets its lock timeout first and resets it last', async () => {
      const sql = migrationSql(MIGRATION)
        .split('\n')
        .filter((line) => line.trim() && !line.startsWith('--'));
      expect(sql[0]).toBe(`SET lock_timeout = '5s';`);
      expect(sql.at(-1)).toBe('RESET lock_timeout;');
      expect(rollbackSql(MIGRATION)).toContain(`DELETE FROM "_prisma_migrations" WHERE "migration_name" = '${MIGRATION}'`);
    });
  });

  describe('the guards, as they are after every migration', () => {
    beforeAll(() => build(after), 120_000);

    it('an order’s two fees are its rates on its books, half up: any other pair is refused', async () => {
      // N1, N2 of 08-03: 13 000 F at 10 % + 3 % = 1 690 F, whoever bears it.
      await insertOrder(ORDER, 'BNH-3112-0100', 13_000, 1_000, [1000, 300], [1_690, 0]);
      await insertOrder(randomUUID(), 'BNH-3112-0101', 13_000, 1_000, [1000, 300], [845, 845]);
      // 13 005 F: 1 690,65 → 1 691 F.
      await insertOrder(randomUUID(), 'BNH-3112-0102', 13_005, 0, [1000, 300], [846, 845]);
      // The provider's rate at 0, and an int that would overflow before the division.
      await insertOrder(randomUUID(), 'BNH-3112-0103', 3_000_000, 0, [1000, 0], [0, 300_000]);
      for (const fees of [[1_689, 0], [1_691, 0], [845, 844], [0, 0]] as [number, number][]) {
        await expect(insertOrder(randomUUID(), 'BNH-3112-0104', 13_000, 1_000, [1000, 300], fees)).rejects.toThrow(/Order_fees_match_rates/);
      }
      await expect(db.query(`UPDATE "Order" SET "providerFeeBps" = 200 WHERE "id" = '${ORDER}'`)).rejects.toThrow(/Order_fees_match_rates/);
    });

    it('the escrow’s own checks: a closing has its date and its kind; no refunded books before a refund is booked', async () => {
      await escrowOfOrder();
      const set = (assignment: string) => db.query(`UPDATE "OrderEscrow" SET ${assignment} WHERE "orderId" = '${ORDER}'`);
      await expect(set(`"closedAt" = now()`)).rejects.toThrow(/OrderEscrow_closed/);
      await expect(set(`"closedAs" = 'RELEASED'`)).rejects.toThrow(/OrderEscrow_closed/);
      await expect(set(`"refundedBooksXaf" = 4000`)).rejects.toThrow(/OrderEscrow_refunded/);
      await expect(set(`"refundedBooksXaf" = -1, "refundBookedAt" = now()`)).rejects.toThrow(/OrderEscrow_refunded/);
      await expect(db.query(`DELETE FROM "Order" WHERE "id" = '${ORDER}'`)).rejects.toThrow(/_fkey/);
    });

    it('AC 6: no UPDATE, no DELETE, no TRUNCATE on either table, nor through TRUNCATE "Order" CASCADE', async () => {
      await book(held(15_690));
      const kept = await contents();
      await expect(db.query(`UPDATE "LedgerEntry" SET "amountXaf" = 1`)).rejects.toThrow(/append-only: UPDATE on LedgerEntry/);
      await expect(db.query(`DELETE FROM "LedgerEntry"`)).rejects.toThrow(/append-only: DELETE on LedgerEntry/);
      await expect(db.query(`UPDATE "LedgerTransaction" SET "lineCount" = 3`)).rejects.toThrow(/append-only: UPDATE on LedgerTransaction/);
      await expect(db.query(`DELETE FROM "LedgerTransaction"`)).rejects.toThrow(/append-only: DELETE on LedgerTransaction/);
      await expect(db.query(`TRUNCATE "LedgerEntry"`)).rejects.toThrow(/append-only: TRUNCATE on LedgerEntry/);
      await expect(db.query(`TRUNCATE "LedgerTransaction" CASCADE`)).rejects.toThrow(/append-only: TRUNCATE on LedgerTransaction/);
      await expect(db.query(`TRUNCATE "Order" CASCADE`)).rejects.toThrow(/append-only: TRUNCATE on LedgerEntry/);
      await expect(db.query(`TRUNCATE "Store" CASCADE`)).rejects.toThrow(/append-only: TRUNCATE on LedgerEntry/);
      expect(await contents()).toEqual(kept);
    });

    it('AC 7: an entry that does not balance, or has not its lines, is never kept', async () => {
      const kept = await contents();
      // Two lines that do not sum to 0.
      await expect(book([{ account: 'PROVIDER_CASH', amount: 1000 }, { account: 'PLATFORM_REVENUE', amount: -999 }])).rejects.toThrow(/does not sum to 0/);
      // One line alone, declared as two, or as one.
      await expect(book([{ account: 'PROVIDER_CASH', amount: 1000 }], 2)).rejects.toThrow(/has 1 lines, 2 expected/);
      await expect(book([{ account: 'PROVIDER_CASH', amount: 1000 }], 1)).rejects.toThrow(/LedgerTransaction_two_lines/);
      // A transaction with no line.
      await expect(book([], 2)).rejects.toThrow(/has 0 lines, 2 expected/);
      expect(await contents()).toEqual(kept);
    });

    it('AC 8: one transaction per origin, whoever writes', async () => {
      const originId = randomUUID();
      const entry = () =>
        inTransaction(db, async () => {
          const id = randomUUID();
          await insertTransaction(2, id, originId);
          for (const line of held(10)) await insertLine(id, line);
        });
      await entry();
      const kept = await contents();
      await expect(entry()).rejects.toThrow(/LedgerTransaction_originKind_originId_key/);
      expect(await contents()).toEqual(kept);
    });

    it('AC 7: a line, or a balanced pair, added later to an old transaction is refused', async () => {
      const old = await book(held(1000));
      const kept = await contents();
      await expect(inTransaction(db, () => insertLine(old, { account: 'PLATFORM_REVENUE', amount: -5 }))).rejects.toThrow(/has 3 lines, 2 expected/);
      await expect(
        inTransaction(db, async () => {
          await insertLine(old, { account: 'PROVIDER_CASH', amount: 5 });
          await insertLine(old, { account: 'PLATFORM_REVENUE', amount: -5 });
        }),
      ).rejects.toThrow(/has 4 lines, 2 expected/);
      expect(await contents()).toEqual(kept);
    });

    it('AC 7: an order’s money held, set aside or to be refunded never goes below 0', async () => {
      const id = randomUUID();
      await insertOrder(id, 'BNH-3112-0110', 1_000, 0, [1000, 0], [100, 0]);
      const kept = await contents();
      const pending: Line = { account: 'REFUNDS_PENDING', amount: -1, orderId: id };
      // A debit takes from a credit account: more than is there.
      await expect(released(id, STORE, 1)).rejects.toThrow(/ESCROW_HELD of order .* below 0/);
      await expect(book([{ account: 'SUSPENSE', amount: 1, orderId: id }, pending], 2, { kind: 'REFUND_OWED' })).rejects.toThrow(/SUSPENSE of order .* below 0/);
      await expect(book([{ ...pending, amount: 1 }, { account: 'PROVIDER_CASH', amount: -1 }], 2, { kind: 'REFUND_SETTLED' })).rejects.toThrow(/REFUNDS_PENDING of order .* below 0/);
      expect(await contents()).toEqual(kept);
      await book(held(1_100, id));
      await expect(released(id, STORE, 1_101)).rejects.toThrow(/ESCROW_HELD of order .* below 0/);
      // All of it, exactly, may go.
      await released(id, STORE, 1_100);
    });

    it('AC 7: two sessions taking the same held money at the same time: the second waits for the first, and is refused', async () => {
      const id = randomUUID();
      await insertOrder(id, 'BNH-3112-0111', 1_000, 0, [1000, 0], [100, 0]);
      await book(held(1_100, id));
      const first = await connect();
      const second = await connect();
      try {
        const take = async (client: pg.Client) => {
          const transactionId = randomUUID();
          await client.query('BEGIN');
          await insertTransaction(2, transactionId, randomUUID(), client, 'REFUND_OWED');
          await insertLine(transactionId, { account: 'ESCROW_HELD', amount: 1_100, orderId: id, storeId: STORE }, client);
          await insertLine(transactionId, { account: 'REFUNDS_PENDING', amount: -1_100, orderId: id }, client);
        };
        await take(first);
        await take(second);
        // The checks of the commit, run now: each has seen only its own lines and what is committed.
        await first.query('SET CONSTRAINTS ALL IMMEDIATE');
        const late = second.query('SET CONSTRAINTS ALL IMMEDIATE').then(() => second.query('COMMIT'));
        const refused = expect(late).rejects.toThrow(/below 0/);
        await new Promise((resolve) => setTimeout(resolve, 300));
        await first.query('COMMIT');
        await refused;
      } finally {
        await first.end();
        await second.end();
      }
      const sum = await db.query(`SELECT sum("amountXaf")::int AS s FROM "LedgerEntry" WHERE "account" = 'ESCROW_HELD' AND "orderId" = $1`, [id]);
      expect(sum.rows[0].s).toBe(0);
    });

    it('AC 7: a line without the order or the shop its account needs, or of 0 F, is refused', async () => {
      const kept = await contents();
      const pair = (line: Line) => book([line, { account: 'PROVIDER_CASH', amount: -Number(line.amount) }]);
      for (const line of [
        { account: 'ESCROW_HELD', amount: -5, storeId: STORE },
        { account: 'ESCROW_HELD', amount: -5, orderId: ORDER },
        { account: 'SUSPENSE', amount: -5 },
        { account: 'REFUNDS_PENDING', amount: -5 },
        { account: 'SHOP_AVAILABLE', amount: -5 },
        { account: 'PAYOUT_IN_FLIGHT', amount: -5 },
      ]) {
        await expect(pair(line), line.account).rejects.toThrow(/LedgerEntry_account_needs/);
      }
      await expect(book([{ account: 'PROVIDER_CASH', amount: 0 }, { account: 'PLATFORM_REVENUE', amount: 0 }])).rejects.toThrow(/LedgerEntry_amount/);
      // Above what a JavaScript number holds exactly.
      await expect(book([{ account: 'PROVIDER_CASH', amount: '9007199254740992' }, { account: 'PLATFORM_REVENUE', amount: '-9007199254740992' }])).rejects.toThrow(/LedgerEntry_amount/);
      expect(await contents()).toEqual(kept);
    });

    it('AC 9: 3 000 000 000 F, past 32 bits, is written and read back exactly', async () => {
      const id = await book([{ account: 'PROVIDER_FEES', amount: 3_000_000_000 }, { account: 'PROVIDER_CASH', amount: -3_000_000_000 }], 2, { kind: 'PROVIDER_FEE' });
      const lines = await db.query(`SELECT "amountXaf"::text AS a FROM "LedgerEntry" WHERE "transactionId" = $1 ORDER BY "amountXaf"`, [id]);
      expect(lines.rows.map((r) => r.a)).toEqual(['-3000000000', '3000000000']);
    });

    it('a line, or an escrow row, never names a shop that is not its order’s; one entry names one shop', async () => {
      const id = randomUUID();
      await insertOrder(id, 'BNH-3112-0120', 1_000, 0, [1000, 0], [100, 0]);
      await book(held(1_100, id));
      const kept = await contents();
      const other = { orderId: id, storeId: OTHER_STORE };
      const right = { orderId: id, storeId: STORE };
      const cash = (amount: number): Line => ({ account: 'PROVIDER_CASH', amount });
      // Every account a line can name an order and a shop on.
      for (const account of ['ESCROW_HELD', 'SUSPENSE', 'REFUNDS_PENDING', 'SHOP_AVAILABLE', 'PAYOUT_IN_FLIGHT', 'PLATFORM_REVENUE', 'PROVIDER_CASH']) {
        await expect(book([{ account, amount: -5, ...other }, cash(5)]), account).rejects.toThrow(/LedgerEntry_orderId_storeId_fkey/);
      }
      // The release of the order's money to another shop.
      const release = (heldOf: object, to: object): Line[] => [
        { account: 'ESCROW_HELD', amount: 1_100, ...heldOf },
        { account: 'SHOP_AVAILABLE', amount: -1_000, ...to },
        { account: 'PLATFORM_REVENUE', amount: -100 },
      ];
      const from = { kind: 'ESCROW_RELEASE', id };
      await expect(book(release(other, { storeId: OTHER_STORE }), 3, from)).rejects.toThrow(/LedgerEntry_orderId_storeId_fkey/);
      // The held line right, the shop's line alone wrong: it need not name the order.
      await expect(book(release(right, { storeId: OTHER_STORE }), 3, from)).rejects.toThrow(/names more than one shop/);
      // A shop's line with its order and no shop, which the composite key would not see.
      for (const account of ['ESCROW_HELD', 'SHOP_AVAILABLE', 'PAYOUT_IN_FLIGHT']) {
        await expect(book([{ account, amount: -5, orderId: id }, cash(5)]), account).rejects.toThrow(/LedgerEntry_account_needs/);
      }
      expect(await contents()).toEqual(kept);

      const intentId = randomUUID();
      const operationId = randomUUID();
      await db.query(`INSERT INTO "PaymentIntent" ("id", "orderId", "purpose", "amountXaf", "operator", "msisdn", "updatedAt") VALUES ($1, $2, 'COLLECTION', 1100, 'MTN', '671731430', now())`, [intentId, id]);
      await db.query(`INSERT INTO "ProviderOperation" ("id", "intentId", "kind", "state", "idoper", "settledAt", "orderOutcome") VALUES ($1, $2, 'COLLECT', 'SUCCEEDED', 'OP-SHOP', now(), 'PAID')`, [operationId, intentId]);
      const escrow = (storeId: string) => db.query(`INSERT INTO "OrderEscrow" ("orderId", "storeId", "operationId", "heldAt") VALUES ($1, $2, $3, now())`, [id, storeId, operationId]);
      await expect(escrow(OTHER_STORE)).rejects.toThrow(/OrderEscrow_orderId_storeId_fkey/);
      await escrow(STORE);
      await expect(db.query(`UPDATE "OrderEscrow" SET "storeId" = '${OTHER_STORE}' WHERE "orderId" = $1`, [id])).rejects.toThrow(/OrderEscrow_orderId_storeId_fkey/);
      // Nothing cascades: an order with lines keeps its shop, and stays.
      await expect(db.query(`UPDATE "Order" SET "storeId" = '${OTHER_STORE}' WHERE "id" = $1`, [id])).rejects.toThrow(/_fkey/);
      await expect(db.query(`DELETE FROM "Order" WHERE "id" = $1`, [id])).rejects.toThrow(/_fkey/);
      // To its own shop, the release goes.
      await book(release(right, { storeId: STORE }), 3, from);
    });

    it('what is in flight for a payout never goes below 0: never both confirmed and returned', async () => {
      const [a, b, c, d] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
      await earned(OTHER_STORE, 18_500);
      await queued(a, 10_000);
      await queued(b, 8_000);
      // All of it confirmed: nothing is left to return, though another payout of the shop is in flight.
      await settled(a, 10_000);
      const kept = await contents();
      await expect(returned(a, 10_000)).rejects.toThrow(/below 0/);
      // A payout never queued, and one queued for another shop.
      await expect(settled(randomUUID(), 1)).rejects.toThrow(/below 0/);
      await expect(settled(b, 1, STORE)).rejects.toThrow(/below 0/);
      expect(await contents()).toEqual(kept);
      // Paid in part: the rest returns, not a franc more.
      await settled(b, 6_000);
      await expect(returned(b, 2_001)).rejects.toThrow(/below 0/);
      await returned(b, 2_000);
      // What came back leaves again: a new disbursement, queued again.
      await queued(c, 2_000);
      await settled(c, 2_000);
      // All of it returned: nothing is left to confirm.
      await queued(d, 500);
      await returned(d, 500);
      await expect(settled(d, 500)).rejects.toThrow(/below 0/);
    });

    it('a payout confirmed and returned at the same time: the second waits for the first, and is refused', async () => {
      const id = randomUUID();
      const other = randomUUID();
      await earned(OTHER_STORE, 1_400);
      await queued(id, 700);
      await queued(other, 700);
      const first = await connect();
      const second = await connect();
      try {
        const write = async (client: pg.Client, kind: string, lines: Line[]) => {
          const transactionId = randomUUID();
          await client.query('BEGIN');
          await insertTransaction(2, transactionId, id, client, kind);
          for (const line of lines) await insertLine(transactionId, line, client);
        };
        await write(first, 'PAYOUT_SETTLED', settledLines(700));
        await write(second, 'PAYOUT_RETURNED', returnedLines(700));
        // The checks of the commit, run now: each has seen only its own lines and what is committed.
        await first.query('SET CONSTRAINTS ALL IMMEDIATE');
        const late = second.query('SET CONSTRAINTS ALL IMMEDIATE').then(() => second.query('COMMIT'));
        const refused = expect(late).rejects.toThrow(/below 0/);
        const waited = await waitsForLock(late);
        await first.query('COMMIT');
        await refused;
        expect(waited).toBe(true);
      } finally {
        await first.end();
        await second.end();
      }
    });

    it('an entry names one shop, a line without a shop counting as its order’s', async () => {
      const [a, b] = [await newStore(), await newStore()];
      const late = await newOrder(a);
      await book([{ account: 'PROVIDER_CASH', amount: 1_100 }, { account: 'SUSPENSE', amount: -1_100, orderId: late }]);
      const done = await newOrder(a);
      await book(held(1_100, done, a));
      await released(done, a, 1_100, 1_000);
      const kept = await contents();
      // Money set aside for shop A's order, credited to shop B.
      await expect(book([{ account: 'SUSPENSE', amount: 1_100, orderId: late }, { account: 'SHOP_AVAILABLE', amount: -1_100, storeId: b }], 2, { kind: 'ESCROW_RELEASE', id: late })).rejects.toThrow(/more than one shop/);
      // Shop A's refund after release, made shop B's debt.
      await expect(
        book([{ account: 'SHOP_AVAILABLE', amount: 1_000, storeId: b }, { account: 'PLATFORM_REVENUE', amount: 100 }, { account: 'REFUNDS_PENDING', amount: -1_100, orderId: done }], 3, { kind: 'REFUND_OWED' }),
      ).rejects.toThrow(/more than one shop/);
      expect(await contents()).toEqual(kept);
    });

    it('an entry names one order: one order’s money never becomes another’s', async () => {
      const [first, second] = [await newOrder(), await newOrder()];
      await book(held(1_100, first));
      const kept = await contents();
      await expect(book([{ account: 'ESCROW_HELD', amount: 1_100, orderId: first, storeId: STORE }, { account: 'REFUNDS_PENDING', amount: -1_100, orderId: second }], 2, { kind: 'REFUND_OWED' })).rejects.toThrow(/more than one order/);
      await expect(book([{ account: 'ESCROW_HELD', amount: 1_100, orderId: first, storeId: STORE }, { account: 'ESCROW_HELD', amount: -1_100, orderId: second, storeId: STORE }], 2, { kind: 'REFUND_OWED' })).rejects.toThrow(/more than one order/);
      expect(await contents()).toEqual(kept);
    });

    it('a payout is never queued above what the shop has; a refund may still leave it owing', async () => {
      const shop = await newStore();
      const queue = (amount: number, storeId = shop) => queued(randomUUID(), amount, storeId);
      const order = await newOrder(shop);
      await book(held(1_100, order, shop));
      await released(order, shop, 1_100, 1_000);
      const kept = await contents();
      await expect(queue(1_001)).rejects.toThrow(/SHOP_AVAILABLE of shop .* below 0/);
      // Another shop's money is not this one's.
      await expect(queue(1, await newStore())).rejects.toThrow(/below 0/);
      expect(await contents()).toEqual(kept);
      await queue(1_000);
      await expect(queue(1)).rejects.toThrow(/below 0/);
      // The refund of an order already paid out: a debt.
      await book([{ account: 'SHOP_AVAILABLE', amount: 1_000, storeId: shop }, { account: 'PLATFORM_REVENUE', amount: 100 }, { account: 'REFUNDS_PENDING', amount: -1_100, orderId: order }], 3, { kind: 'REFUND_OWED' });
      expect(await balance('SHOP_AVAILABLE', 'storeId', shop)).toBe(1_000);
      // The next earnings pay the debt first.
      await earned(shop, 1_500);
      await expect(queue(501)).rejects.toThrow(/below 0/);
      await queue(500);
    });

    it('two payouts of one shop queued at the same time: the second waits on the shop’s row, and is refused', async () => {
      const shop = await newStore();
      await earned(shop, 1_000);
      const entry = { kind: 'PAYOUT_QUEUED', lines: queuedLines(700, shop) };
      const { refusal, waited } = await race([entry, entry]);
      expect(refusal).toMatch(/below 0/);
      expect(waited).toBe(true);
      expect(await balance('SHOP_AVAILABLE', 'storeId', shop)).toBe(-300);
    });

    const takeHeld = (order: string, storeId = STORE): { kind: string; lines: Line[] } => ({ kind: 'REFUND_OWED', lines: [{ account: 'ESCROW_HELD', amount: 1_100, orderId: order, storeId }, { account: 'REFUNDS_PENDING', amount: -1_100, orderId: order }] });

    it('the ledger is written under READ COMMITTED only: an older snapshot would let two writers take the same money', async () => {
      for (const isolation of ['REPEATABLE READ', 'SERIALIZABLE']) {
        const order = await newOrder();
        await book(held(1_100, order));
        await expect(race([takeHeld(order), takeHeld(order)], isolation), isolation).rejects.toThrow(/written under READ COMMITTED only/);
        expect(await balance('ESCROW_HELD', 'orderId', order), isolation).toBe(-1_100);
      }
    });

    it('a SERIALIZABLE writer never takes again what a READ COMMITTED one took since it began', async () => {
      const shop = await newStore();
      await earned(shop, 1_000);
      const order = await newOrder();
      await book(held(1_100, order));
      /** A SERIALIZABLE session reads, another books `entry` and commits, then the first books it too. */
      const afterReadCommitted = async (entry: { kind: string; lines: Line[] }) => {
        const session = await connect();
        try {
          await session.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
          await session.query('SELECT 1 FROM "Store" LIMIT 1');
          await book(entry.lines, entry.lines.length, { kind: entry.kind });
          const id = randomUUID();
          await expect(
            (async () => {
              await insertTransaction(entry.lines.length, id, randomUUID(), session, entry.kind);
              for (const line of entry.lines) await insertLine(id, line, session);
              await session.query('COMMIT');
            })(),
            entry.kind,
          ).rejects.toThrow(/written under READ COMMITTED only/);
        } finally {
          await session.end();
        }
      };
      await afterReadCommitted({ kind: 'PAYOUT_QUEUED', lines: queuedLines(1_000, shop) });
      await afterReadCommitted(takeHeld(order));
      // Each taken once, by the READ COMMITTED writer.
      expect([await balance('SHOP_AVAILABLE', 'storeId', shop), await balance('PAYOUT_IN_FLIGHT', 'storeId', shop), await balance('ESCROW_HELD', 'orderId', order)]).toEqual([0, -1_000, 0]);
    });

    it('the money in flight for a payout is what its own payout entries put there', async () => {
      const shop = await newStore();
      await earned(shop, 800);
      const [other, id] = [randomUUID(), randomUUID()];
      await queued(other, 500, shop);
      // Never queued under this disbursement, though the shop has money in flight under another.
      await expect(settled(id, 1, shop)).rejects.toThrow(/PAYOUT_IN_FLIGHT .* below 0/);
      await queued(id, 300, shop);
      await expect(settled(id, 301, shop)).rejects.toThrow(/PAYOUT_IN_FLIGHT .* below 0/);
      await settled(id, 300, shop);
      expect(await balance('PAYOUT_IN_FLIGHT', 'storeId', shop)).toBe(-500);
    });

    it('money in flight is moved by a payout’s own entries only, whatever the origin id', async () => {
      const shop = await newStore();
      await earned(shop, 1_000);
      const id = randomUUID();
      await queued(id, 1_000, shop);
      const kept = await contents();
      for (const kind of ['REFUND_SETTLED', 'PROVIDER_FEE', 'OWNER_WITHDRAWAL']) {
        // Taken out under the payout's own disbursement, and put there without one.
        await expect(book(settledLines(1_000, shop), 2, { kind, id }), kind).rejects.toThrow(notPlanned('debit', 'PAYOUT_IN_FLIGHT', kind));
        await expect(book([inFlight(-1_000, shop), { account: 'PROVIDER_CASH', amount: 1_000 }], 2, { kind }), kind).rejects.toThrow(notPlanned('credit', 'PAYOUT_IN_FLIGHT', kind));
      }
      expect(await contents()).toEqual(kept);
      await settled(id, 1_000, shop);
    });

    it('a payout is queued from, and returned to, the shop’s money only', async () => {
      const shop = await newStore();
      const order = await newOrder(shop);
      await book(held(1_100, order, shop));
      const empty = await newStore();
      const paying = await newStore();
      await earned(paying, 500);
      const id = randomUUID();
      await queued(id, 500, paying);
      const kept = await contents();
      const queue = (lines: Line[]) => book(lines, lines.length, { kind: 'PAYOUT_QUEUED' });
      // From our commission, from the cash, and from an order's money still held.
      await expect(queue([{ account: 'PLATFORM_REVENUE', amount: 5_000 }, inFlight(-5_000, empty)])).rejects.toThrow(notPlanned('debit', 'PLATFORM_REVENUE', 'PAYOUT_QUEUED'));
      await expect(queue([{ account: 'PROVIDER_CASH', amount: 5_000 }, inFlight(-5_000, empty)])).rejects.toThrow(notPlanned('debit', 'PROVIDER_CASH', 'PAYOUT_QUEUED'));
      await expect(queue([{ account: 'ESCROW_HELD', amount: 1_100, orderId: order, storeId: shop }, inFlight(-1_100, shop)])).rejects.toThrow(notPlanned('debit', 'ESCROW_HELD', 'PAYOUT_QUEUED'));
      // The shop's line given back in the same entry: its balance never moves, yet 700 F would be in flight.
      await expect(queue([...queuedLines(700, empty), { account: 'SHOP_AVAILABLE', amount: -700, storeId: empty }, { account: 'PLATFORM_REVENUE', amount: 700 }])).rejects.toThrow(notPlanned('credit', 'SHOP_AVAILABLE', 'PAYOUT_QUEUED'));
      // Returned to anything but the shop.
      await expect(book([inFlight(500, paying), { account: 'PLATFORM_REVENUE', amount: -500 }], 2, { kind: 'PAYOUT_RETURNED', id })).rejects.toThrow(notPlanned('credit', 'PLATFORM_REVENUE', 'PAYOUT_RETURNED'));
      expect(await contents()).toEqual(kept);
      await returned(id, 500, paying);
    });

    it('a payout is confirmed from what is in flight to the cash, never straight from the shop’s money', async () => {
      const shop = await newStore();
      const kept = await contents();
      await expect(book([{ account: 'SHOP_AVAILABLE', amount: 9_000, storeId: shop }, { account: 'PROVIDER_CASH', amount: -9_000 }], 2, { kind: 'PAYOUT_SETTLED' })).rejects.toThrow(
        notPlanned('debit', 'SHOP_AVAILABLE', 'PAYOUT_SETTLED'),
      );
      expect(await contents()).toEqual(kept);
    });

    it('every kind, account and side: what the specs plan is accepted, everything else is refused', async () => {
      const enumValues = async (type: string) => (await db.query(`SELECT unnest(enum_range(NULL::"${type}"))::text AS v`)).rows.map((r) => r.v as string);
      const [kinds, accounts] = [await enumValues('LedgerOriginKind'), await enumValues('LedgerAccount')];
      // By equality: a kind or an account that `PLANNED` does not name turns this red.
      expect([...kinds].sort()).toEqual(Object.keys(PLANNED).sort());
      expect([...accounts].sort()).toEqual([...new Set(Object.values(PLANNED).flatMap((sides) => [...sides.debit, ...sides.credit]))].sort());

      // Money on every account a line may take from, so that only the list can refuse one of 1 F.
      const shop = await newStore();
      const order = await newOrder(shop);
      const payout = randomUUID();
      await earned(shop, 1_000);
      await queued(payout, 500, shop);
      await book(held(1_000, order, shop));
      await book([{ account: 'PROVIDER_CASH', amount: 1_000 }, { account: 'SUSPENSE', amount: -1_000, orderId: order }]);
      await book([{ account: 'ESCROW_HELD', amount: 500, orderId: order, storeId: shop }, { account: 'REFUNDS_PENDING', amount: -500, orderId: order }], 2, { kind: 'REFUND_OWED' });
      const owner: Record<string, Partial<Line>> = {
        ESCROW_HELD: { orderId: order, storeId: shop },
        SUSPENSE: { orderId: order },
        REFUNDS_PENDING: { orderId: order, storeId: shop },
        SHOP_AVAILABLE: { storeId: shop },
        PAYOUT_IN_FLIGHT: { storeId: shop },
      };
      const originOf: Record<string, string> = { ESCROW_RELEASE: order, PAYOUT_SETTLED: payout, PAYOUT_RETURNED: payout };
      const lineOf = (side: Side, account: string): Line => ({ account, amount: side === 'debit' ? 1 : -1, ...owner[account] });
      const kept = await contents();

      /** The entry's own checks of the commit, then nothing of it is kept: each case starts from the same money. */
      const outcome = async (kind: string, side: Side, account: string): Promise<string> => {
        const opposite: Side = side === 'debit' ? 'credit' : 'debit';
        const id = randomUUID();
        await db.query('BEGIN');
        try {
          await insertTransaction(2, id, originOf[kind] ?? randomUUID(), db, kind);
          await insertLine(id, lineOf(side, account));
          // The other line is a planned one: only the first can be refused.
          await insertLine(id, lineOf(opposite, PLANNED[kind]![opposite][0]!));
          await db.query('SET CONSTRAINTS ALL IMMEDIATE');
          return 'accepted';
        } catch (error) {
          return (error as Error).message;
        } finally {
          await db.query('ROLLBACK');
        }
      };

      const [found, expected]: Record<string, string>[] = [{}, {}];
      for (const kind of Object.keys(PLANNED)) {
        for (const account of accounts) {
          for (const side of ['debit', 'credit'] as const) {
            const name = `${kind}: ${side} ${account}`;
            found![name] = await outcome(kind, side, account);
            expected![name] = PLANNED[kind]![side].includes(account) ? 'accepted' : `A ${side} of ledger account ${account} does not belong to an entry ${kind}`;
          }
        }
      }
      expect(found).toEqual(expected);
      expect(Object.keys(expected!)).toHaveLength(162);
      expect(Object.values(expected!).filter((o) => o === 'accepted')).toHaveLength(27);
      expect(await contents()).toEqual(kept);
    });

    it('a payout’s entry written backwards is refused: a shop with nothing neither gets money out nor is credited', async () => {
      const shop = await newStore();
      const id = randomUUID();
      const kept = await contents();
      const backwards = (lines: Line[]) => lines.map((line) => ({ ...line, amount: -Number(line.amount) }));
      // « Returned » backwards puts in flight, without the check of the shop's balance, what « settled » then pays.
      await expect(book(backwards(returnedLines(5_000, shop)), 2, { kind: 'PAYOUT_RETURNED', id })).rejects.toThrow(notPlanned('credit', 'PAYOUT_IN_FLIGHT', 'PAYOUT_RETURNED'));
      // « Settled » backwards puts in flight, from the cash, what « returned » then credits to the shop.
      await expect(book(backwards(settledLines(5_000, shop)), 2, { kind: 'PAYOUT_SETTLED', id })).rejects.toThrow(notPlanned('credit', 'PAYOUT_IN_FLIGHT', 'PAYOUT_SETTLED'));
      // Nor is money in flight given back as « queued » again.
      await expect(book(backwards(queuedLines(5_000, shop)), 2, { kind: 'PAYOUT_QUEUED', id })).rejects.toThrow(notPlanned('credit', 'SHOP_AVAILABLE', 'PAYOUT_QUEUED'));
      expect(await contents()).toEqual(kept);
    });

    it('a refund sent, a fee or a withdrawal never takes a shop’s money to the cash', async () => {
      const shop = await newStore();
      await earned(shop, 1_000);
      const kept = await contents();
      for (const kind of ['REFUND_SETTLED', 'PROVIDER_FEE', 'OWNER_WITHDRAWAL']) {
        const entry = book([{ account: 'SHOP_AVAILABLE', amount: 1_000, storeId: shop }, { account: 'PROVIDER_CASH', amount: -1_000 }], 2, { kind });
        await expect(entry, kind).rejects.toThrow(notPlanned('debit', 'SHOP_AVAILABLE', kind));
      }
      expect(await contents()).toEqual(kept);
    });

    it('a fee or a withdrawal typed wrong is answered by the reverse entry', async () => {
      const sum = async (account: string) => (await db.query(`SELECT COALESCE(sum("amountXaf"), 0)::bigint::text AS s FROM "LedgerEntry" WHERE "account" = $1::"LedgerAccount"`, [account])).rows[0].s as string;
      for (const [kind, account] of [['PROVIDER_FEE', 'PROVIDER_FEES'], ['OWNER_WITHDRAWAL', 'OWNER_WITHDRAWN']] as const) {
        const start = [await sum(account), await sum('PROVIDER_CASH')];
        for (const amount of [3_000, -3_000]) await book([{ account, amount }, { account: 'PROVIDER_CASH', amount: -amount }], 2, { kind });
        expect([await sum(account), await sum('PROVIDER_CASH')], kind).toEqual(start);
      }
    });

    it('an order is released once: its release has no other origin than the order', async () => {
      const shop = await newStore();
      const order = await newOrder(shop);
      await book(held(1_100, order, shop));
      await expect(book(releaseLines(order, shop, 500), 2, { kind: 'ESCROW_RELEASE' })).rejects.toThrow(/The release of order .* has another origin/);
      await released(order, shop, 500);
      const kept = await contents();
      await expect(released(order, shop, 600)).rejects.toThrow(/LedgerTransaction_originKind_originId_key/);
      await expect(book(releaseLines(order, shop, 600), 2, { kind: 'ESCROW_RELEASE' })).rejects.toThrow(/has another origin/);
      expect(await contents()).toEqual(kept);
    });

    it('an order is never refunded more than was received for it, before or after its release, in turn or at once', async () => {
      const shop = await newStore();
      await earned(shop, 5_000);
      const paid = async () => {
        const order = await newOrder(shop);
        await book(held(1_100, order, shop));
        return order;
      };
      const owed = (order: string, amount: number): { kind: string; lines: Line[] } => ({
        kind: 'REFUND_OWED',
        lines: [{ account: 'SHOP_AVAILABLE', amount, storeId: shop }, { account: 'REFUNDS_PENDING', amount: -amount, orderId: order }],
      });
      const refund = (order: string, amount: number) => book(owed(order, amount).lines, 2, { kind: 'REFUND_OWED' });
      // Released, refunded and sent back: the shop still has money, the reader is owed nothing more.
      const order = await paid();
      await released(order, shop, 1_100, 1_000);
      await refund(order, 700);
      await book([{ account: 'REFUNDS_PENDING', amount: 700, orderId: order }, { account: 'PROVIDER_CASH', amount: -700 }], 2, { kind: 'REFUND_SETTLED' });
      const kept = await contents();
      await expect(refund(order, 401)).rejects.toThrow(/refunded more than was received/);
      // From our revenue too, and for an order nothing was received for.
      await expect(book([{ account: 'PLATFORM_REVENUE', amount: 401 }, { account: 'REFUNDS_PENDING', amount: -401, orderId: order }], 2, { kind: 'REFUND_OWED' })).rejects.toThrow(/refunded more than was received/);
      await expect(refund(await newOrder(shop), 1)).rejects.toThrow(/refunded more than was received/);
      expect(await contents()).toEqual(kept);
      await refund(order, 400);
      // Paid twice, refunded twice.
      const twice = await paid();
      await book([{ account: 'PROVIDER_CASH', amount: 1_100 }, { account: 'SUSPENSE', amount: -1_100, orderId: twice }]);
      await book([{ account: 'SUSPENSE', amount: 1_100, orderId: twice }, { account: 'REFUNDS_PENDING', amount: -1_100, orderId: twice }], 2, { kind: 'REFUND_OWED' });
      await book(takeHeld(twice, shop).lines, 2, { kind: 'REFUND_OWED' });
      await expect(refund(twice, 1)).rejects.toThrow(/refunded more than was received/);
      // Two at once: the second waits on the order's row.
      const raced = await paid();
      await released(raced, shop, 1_100, 1_000);
      const { refusal, waited } = await race([owed(raced, 700), owed(raced, 700)]);
      expect(refusal).toMatch(/refunded more than was received/);
      expect(waited).toBe(true);
      expect(await balance('REFUNDS_PENDING', 'orderId', raced)).toBe(-700);
    });

    it('a temporary table of the same name never hides the ledger from its checks', async () => {
      const session = await connect();
      try {
        await session.query(`CREATE TEMP TABLE "LedgerEntry" (LIKE public."LedgerEntry")`);
        const id = randomUUID();
        await session.query('BEGIN');
        await insertTransaction(2, id, randomUUID(), session, 'PROVIDER_FEE');
        const line = (table: string, amount: number) => session.query(`INSERT INTO ${table} ("id", "transactionId", "account", "amountXaf") VALUES (gen_random_uuid(), $1, 'PROVIDER_CASH', $2)`, [id, amount]);
        // A balanced pair in the shadow table, one unbalanced line in the ledger.
        await line('pg_temp."LedgerEntry"', 7);
        await line('pg_temp."LedgerEntry"', -7);
        await line('public."LedgerEntry"', 99_999);
        await expect(session.query('COMMIT')).rejects.toThrow(/has 1 lines, 2 expected/);
      } finally {
        await session.end();
      }
    });

    it('a partial refund while held, sent in two disbursements, then the rest released', async () => {
      const shop = await newStore();
      const order = await newOrder(shop);
      const heldOf = { orderId: order, storeId: shop };
      const owed = { account: 'REFUNDS_PENDING', orderId: order };
      await book(held(1_100, order, shop));
      await book([{ account: 'ESCROW_HELD', amount: 440, ...heldOf }, { ...owed, amount: -440 }], 2, { kind: 'REFUND_OWED' });
      for (const sent of [200, 240]) await book([{ ...owed, amount: sent }, { account: 'PROVIDER_CASH', amount: -sent }], 2, { kind: 'REFUND_SETTLED' });
      await book([{ account: 'ESCROW_HELD', amount: 660, ...heldOf }, { account: 'SHOP_AVAILABLE', amount: -600, storeId: shop }, { account: 'PLATFORM_REVENUE', amount: -60 }], 3, { kind: 'ESCROW_RELEASE', id: order });
      expect([await balance('ESCROW_HELD', 'orderId', order), await balance('REFUNDS_PENDING', 'orderId', order), await balance('SHOP_AVAILABLE', 'storeId', shop)]).toEqual([0, 0, -600]);
    });

    it('a whole refund after the release was paid out: the shop owes it', async () => {
      const shop = await newStore();
      const order = await newOrder(shop);
      await book(held(1_100, order, shop));
      await book([{ account: 'ESCROW_HELD', amount: 1_100, orderId: order, storeId: shop }, { account: 'SHOP_AVAILABLE', amount: -1_000, orderId: order, storeId: shop }, { account: 'PLATFORM_REVENUE', amount: -100 }], 3, { kind: 'ESCROW_RELEASE', id: order });
      const payout = randomUUID();
      await queued(payout, 1_000, shop);
      await settled(payout, 1_000, shop);
      await book([{ account: 'SHOP_AVAILABLE', amount: 1_000, orderId: order, storeId: shop }, { account: 'PLATFORM_REVENUE', amount: 100 }, { account: 'REFUNDS_PENDING', amount: -1_100, orderId: order }], 3, { kind: 'REFUND_OWED' });
      expect(await balance('SHOP_AVAILABLE', 'storeId', shop)).toBe(1_000);
      await book([{ account: 'REFUNDS_PENDING', amount: 1_100, orderId: order }, { account: 'PROVIDER_CASH', amount: -1_100 }], 2, { kind: 'REFUND_SETTLED' });
    });

    it('money set aside is refunded, and nothing else: no planned entry holds it again for its order', async () => {
      const setAside = async () => {
        const order = await newOrder();
        await book([{ account: 'PROVIDER_CASH', amount: 1_100 }, { account: 'SUSPENSE', amount: -1_100, orderId: order }]);
        return order;
      };
      const refunded = await setAside();
      await book([{ account: 'SUSPENSE', amount: 1_100, orderId: refunded }, { account: 'REFUNDS_PENDING', amount: -1_100, orderId: refunded }], 2, { kind: 'REFUND_OWED' });
      const kept = await setAside();
      for (const kind of Object.keys(PLANNED).filter((k) => k !== 'REFUND_OWED')) {
        const again = book([{ account: 'SUSPENSE', amount: 1_100, orderId: kept }, { account: 'ESCROW_HELD', amount: -1_100, orderId: kept, storeId: STORE }], 2, { kind });
        await expect(again, kind).rejects.toThrow(notPlanned('debit', 'SUSPENSE', kind));
      }
      expect([await balance('SUSPENSE', 'orderId', refunded), await balance('SUSPENSE', 'orderId', kept), await balance('ESCROW_HELD', 'orderId', kept)]).toEqual([0, -1_100, 0]);
    });

    it('a payout partly confirmed and partly returned, in one database transaction or two, and what came back queued again', async () => {
      const shop = await newStore();
      await earned(shop, 2_000);
      const [apart, together, again] = [randomUUID(), randomUUID(), randomUUID()];
      await queued(apart, 1_000, shop);
      await queued(together, 1_000, shop);
      await settled(apart, 600, shop);
      await returned(apart, 400, shop);
      // Both parts, and the 800 F now available queued again, in one commit.
      await inTransaction(db, async () => {
        for (const [kind, originId, lines] of [
          ['PAYOUT_SETTLED', together, settledLines(600, shop)],
          ['PAYOUT_RETURNED', together, returnedLines(400, shop)],
          ['PAYOUT_QUEUED', again, queuedLines(800, shop)],
        ] as const) {
          const id = randomUUID();
          await insertTransaction(2, id, originId, db, kind);
          for (const line of lines) await insertLine(id, line);
        }
      });
      expect([await balance('SHOP_AVAILABLE', 'storeId', shop), await balance('PAYOUT_IN_FLIGHT', 'storeId', shop)]).toEqual([0, -800]);
    });

    it('a kind or an account added later is refused until the list names it', async () => {
      const order = await newOrder();
      await book(held(1_100, order));
      await db.query(`ALTER TYPE "LedgerOriginKind" ADD VALUE 'LATER_KIND'`);
      await db.query(`ALTER TYPE "LedgerAccount" ADD VALUE 'LATER_ACCOUNT'`);
      const kept = await contents();
      await expect(book(takeHeld(order).lines, 2, { kind: 'LATER_KIND' })).rejects.toThrow(notPlanned('debit', 'ESCROW_HELD', 'LATER_KIND'));
      for (const kind of Object.keys(PLANNED)) {
        await expect(book([{ account: 'LATER_ACCOUNT', amount: 5 }, { account: 'LATER_ACCOUNT', amount: -5 }], 2, { kind }), kind).rejects.toThrow(notPlanned('debit', 'LATER_ACCOUNT', kind));
      }
      expect(await contents()).toEqual(kept);
    });
  });

});
