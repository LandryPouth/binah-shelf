import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';
import { pgRun, recomputedSummary, recomputedWorks, storedSummary, storedWorks } from '../fixtures/stock-summary.js';

/**
 * Migration 20261230120000_one_book_one_result (story 15-11): the work of each printing and the
 * summaries per work. On a database of the previous schema holding pairs, lone books and copies in
 * every state, the group and the summaries equal their recomputation once applied; writes of the
 * previous code (which names none of the new columns) keep working; the rollback gives back 05-06's
 * functions word for word and leaves the app's tables as they were; the migration applies again.
 * Applied or rolled back under writes, both wait
 * their turn. On a scratch database of its own (`<test db>_works_migration_test`), a fresh one per test.
 */
const MIGRATION = '20261230120000_one_book_one_result';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_works_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const id = (kind: number, n: number) => `00000000-0000-4000-8000-${String(kind * 1000 + n).padStart(12, '0')}`;
const SHOP_DOUALA = id(1, 1);
const SHOP_YAOUNDE = id(1, 2);
const SHOP_SUSPENDED = id(1, 3);

/** [title, author, language, rayon] */
const BOOKS: Array<[string, string, string | null, string | null]> = [
  ['Deep Work', 'Cal Newport', 'en', null],
  ['Deep Work', 'Newport, Cal', 'fr', 'BUSINESS'],
  ['Nudge', 'Thaler et Sunstein', 'fr', 'ESSAIS'],
  ['Nudge', 'Thaler & Sunstein', 'en', null],
  ['Mathématiques', 'Collectif', 'fr', 'SCOLAIRE'],
  ['Mathématiques', 'Collectif', 'en', 'SCOLAIRE'],
  ['Traction', 'Gabriel Weinberg', 'en', 'BUSINESS'],
  ['Traction', 'Gino Wickman', 'en', 'BUSINESS'],
  ['L’Aventure ambiguë', 'Cheikh Hamidou Kane', null, 'ROMANS'],
];
const BOOK_IDS = BOOKS.map((_, n) => id(2, n + 1));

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

  let listing = 0;
  const copy = (book: string, store: string, values: { price?: number; condition?: string; quantity?: number; status?: string } = {}) =>
    db.query(
      `INSERT INTO "Listing" ("id", "bookId", "editionId", "storeId", "priceXaf", "condition", "quantity", "status", "publishedAt", "createdAt", "updatedAt")
       VALUES ($1, $2, (SELECT "id" FROM "BookEdition" WHERE "bookId" = $2), $3, $4, $5::"BookCondition", $6, $7::"ListingStatus", CASE WHEN $7 = 'DRAFT' THEN NULL ELSE now() END, '2026-11-01 10:00:00', now())`,
      [id(4, ++listing), book, store, values.price ?? 2500, values.condition ?? 'GOOD', values.quantity ?? 1, values.status ?? 'PUBLISHED'],
    );

  const book = async (bookId: string, [title, author, language, rayon]: (typeof BOOKS)[number], createdAt: string) => {
    await db.query(
      `INSERT INTO "Book" ("id", "slug", "title", "author", "language", "rayon", "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $5, $6::"Rayon", $7::timestamp, $7::timestamp)`,
      [bookId, `livre-${bookId.slice(-4)}`, title, author, language, rayon, createdAt],
    );
    await db.query(`INSERT INTO "BookEdition" ("id", "bookId", "updatedAt") VALUES (gen_random_uuid(), $1, now())`, [bookId]);
  };

  /** Every table of the app with its row count, and the columns of "Book". */
  const appShape = async () => ({
    tables: (
      await db.query(
        `SELECT c.relname AS "table", (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I', c.relname), false, true, '')))[1]::text::int AS "rows"
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname NOT IN ('WorkStockSummary', 'WorkOfferSummary', '_prisma_migrations') ORDER BY 1`,
      )
    ).rows,
    columns: (
      await db.query(
        `SELECT "table_name", "column_name", "data_type", "is_nullable", "generation_expression" FROM information_schema.columns
         WHERE "table_schema" = 'public' AND "table_name" NOT IN ('WorkStockSummary', 'WorkOfferSummary', '_prisma_migrations') ORDER BY 1, 2`,
      )
    ).rows,
    books: (await db.query(`SELECT "id", "title", "author", "language", "rayon", "updatedAt" FROM "Book" ORDER BY "id"`)).rows,
  });
  /** Every function and trigger of the public schema, word for word. */
  const code = async () => ({
    functions: (
      await db.query(
        `SELECT p.proname AS "name", pg_get_functiondef(p.oid) AS "def" FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname LIKE 'binah\\_%' ORDER BY 1, 2`,
      )
    ).rows,
    triggers: (await db.query(`SELECT tgname, pg_get_triggerdef(oid) AS "def" FROM pg_trigger WHERE NOT tgisinternal ORDER BY 1, 2`)).rows,
    indexes: (await db.query(`SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename NOT IN ('_prisma_migrations') ORDER BY 1`)).rows,
  });

  beforeEach(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(
      `INSERT INTO "Store" ("id", "slug", "name", "district", "city", "status", "suspendedAt", "updatedAt") VALUES
         ('${SHOP_DOUALA}', 'douala', 'Douala', 'Akwa', 'DOUALA', 'APPROVED', NULL, now()),
         ('${SHOP_YAOUNDE}', 'yaounde', 'Yaoundé', 'Bastos', 'YAOUNDE', 'APPROVED', NULL, now()),
         ('${SHOP_SUSPENDED}', 'suspended', 'Suspendue', 'Bastos', 'YAOUNDE', 'SUSPENDED', now(), now())`,
    );
    for (const [n, values] of BOOKS.entries()) await book(BOOK_IDS[n]!, values, `2026-10-0${n + 1} 10:00:00`);
    const [workEn, workFr, nudgeFr, nudgeEn, mathsFr, mathsEn] = BOOK_IDS as [string, string, string, string, string, string];
    // The dev data's « deep work »: one shop with both languages, another with French; and a suspended shop.
    await copy(workEn, SHOP_DOUALA, { price: 3000 });
    await copy(workFr, SHOP_DOUALA, { price: 6000, condition: 'NEW' });
    await copy(workFr, SHOP_YAOUNDE, { price: 8500 });
    await copy(workEn, SHOP_SUSPENDED, { price: 100 });
    await copy(nudgeFr, SHOP_YAOUNDE);
    await copy(nudgeEn, SHOP_YAOUNDE, { quantity: 0 });
    await copy(mathsFr, SHOP_DOUALA);
    await copy(mathsEn, SHOP_DOUALA, { status: 'DRAFT' });
    await copy(BOOK_IDS[6]!, SHOP_DOUALA);
    await copy(BOOK_IDS[8]!, SHOP_YAOUNDE);
  });

  afterEach(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('groups and fills from the data, the previous code writes on, the rollback gives back the previous schema and it applies again', async () => {
    const run = pgRun(db);
    const shapeBefore = await appShape();
    const codeBefore = await code();
    const offersBefore = await storedSummary(run, BOOK_IDS);

    await db.query(migrationSql(MIGRATION));
    const applied = await storedWorks(run, BOOK_IDS);
    expect(applied).toEqual(await recomputedWorks(run, BOOK_IDS));
    const workOf = new Map((applied.groups as Array<{ id: string; workId: string }>).map((g) => [g.id, g.workId]));
    const [en, fr, nudgeFr, nudgeEn, mathsFr, mathsEn, traction, other, lone] = BOOK_IDS as string[];
    expect([en, fr, nudgeFr, nudgeEn].map((b) => workOf.get(b!))).toEqual([en, en, nudgeFr, nudgeFr]);
    expect([mathsFr, mathsEn, traction, other, lone].map((b) => workOf.get(b!))).toEqual([mathsFr, mathsEn, traction, other, lone]);
    // « Deep Work » : two shops, from 3 000, its rayon the oldest printing that has one.
    const deep = (applied.works as Array<{ workId: string; scope: string; shopsCount: number; minPriceXaf: number; rayon: string }>).filter((w) => w.workId === en);
    expect(deep.map((w) => [w.scope, w.shopsCount, w.minPriceXaf, w.rayon])).toEqual([
      ['*', 2, 3000, 'BUSINESS'],
      ['en', 1, 3000, 'BUSINESS'],
      ['fr', 2, 6000, 'BUSINESS'],
    ]);
    // Nothing else moved: the books (their dates too) and the per-book summaries are as they were.
    expect((await appShape()).books).toEqual(shapeBefore.books);
    expect(await storedSummary(run, BOOK_IDS)).toEqual(offersBefore);

    // The previous code, which names none of the new columns, writes on: a new printing joins its work.
    const added = id(2, 20);
    await book(added, ['Traction', 'Weinberg Gabriel', 'fr', null], '2026-12-01 10:00:00');
    await copy(added, SHOP_YAOUNDE, { price: 700 });
    await db.query(`UPDATE "Book" SET "title" = 'Traction' WHERE "id" = $1`, [added]);
    await db.query(`UPDATE "Listing" SET "priceXaf" = "priceXaf" + 1 WHERE "bookId" = $1`, [added]);
    await db.query(`UPDATE "Store" SET "status" = 'APPROVED', "suspendedAt" = NULL WHERE "id" = $1`, [SHOP_SUSPENDED]);
    const all = [...BOOK_IDS, added];
    expect(await storedWorks(run, all)).toEqual(await recomputedWorks(run, all));
    expect(await storedSummary(run, all)).toEqual(await recomputedSummary(run, all));
    await db.query(`UPDATE "Store" SET "status" = 'SUSPENDED', "suspendedAt" = now() WHERE "id" = $1`, [SHOP_SUSPENDED]);
    await db.query(`DELETE FROM "Listing" WHERE "bookId" = $1`, [added]);
    await db.query(`DELETE FROM "Book" WHERE "id" = $1`, [added]);
    expect(await storedWorks(run, BOOK_IDS)).toEqual(applied);

    // The rollback.
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES
        (gen_random_uuid()::text, 'stub', now(), $1, 1), (gen_random_uuid()::text, 'stub', now(), $2, 1)`,
      [MIGRATION, before[before.length - 1]],
    );
    const shapeApplied = (await appShape()).books;
    await db.query('BEGIN');
    await db.query(readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8'));
    await db.query('COMMIT');
    expect(await code()).toEqual(codeBefore);
    const shapeAfter = await appShape();
    expect(shapeAfter.columns).toEqual(shapeBefore.columns);
    expect(shapeAfter.books).toEqual(shapeApplied);
    expect((await db.query(`SELECT count(*)::int AS "n" FROM pg_class WHERE relname IN ('WorkStockSummary', 'WorkOfferSummary')`)).rows).toEqual([{ n: 0 }]);
    expect((await db.query(`SELECT "migration_name" FROM "_prisma_migrations"`)).rows).toEqual([{ migration_name: before[before.length - 1] }]);
    // A write without it needs nothing of it.
    await db.query(`UPDATE "Book" SET "rayon" = "rayon", "language" = 'fr' WHERE "id" = $1`, [lone]);
    await db.query(`UPDATE "Book" SET "language" = NULL WHERE "id" = $1`, [lone]);
    await db.query(`UPDATE "Listing" SET "priceXaf" = "priceXaf" + 1`);
    await db.query(`UPDATE "Listing" SET "priceXaf" = "priceXaf" - 1`);

    // And it applies again, from the data as it is.
    await db.query(migrationSql(MIGRATION));
    expect(await storedWorks(run, BOOK_IDS)).toEqual(applied);
  });

  /** A session of its own on the scratch database, and its backend. */
  async function session(): Promise<{ client: pg.Client; pid: number }> {
    const client = new pg.Client({ connectionString: scratch.url });
    await client.connect();
    const { rows } = await client.query<{ pid: number }>('SELECT pg_backend_pid() AS "pid"');
    return { client, pid: rows[0]!.pid };
  }

  /** Until the backend `pid` waits for a lock, read from pg_locks (10 s at most). */
  async function waiting(observer: pg.Client, pid: number): Promise<void> {
    for (let attempt = 0; attempt < 500; attempt++) {
      const { rows } = await observer.query('SELECT 1 FROM pg_locks WHERE "pid" = $1 AND NOT "granted"', [pid]);
      if (rows.length > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(`backend ${pid} never waited for a lock`);
  }

  /** Settles to 'done' or to the error's message: never an unhandled rejection while others are awaited. */
  const outcome = (query: Promise<unknown>) =>
    query.then(
      () => 'done',
      (error: unknown) => (error as Error).message,
    );

  /**
   * A write under way when `script` starts, its locks taken and its write not yet made (`first`),
   * then the write. Answers how both ended: neither is cancelled when the script waits for the write
   * while it holds nothing the write needs.
   */
  async function writeUnderWay(first: string[], script: string): Promise<{ script: string; write: string }> {
    const writer = await session();
    const observer = await session();
    const running = await db.query<{ pid: number }>('SELECT pg_backend_pid() AS "pid"');
    try {
      await writer.client.query('BEGIN');
      for (const statement of first) await writer.client.query(statement);
      const ran = outcome(db.query(script));
      await waiting(observer.client, running.rows[0]!.pid);
      const write = await outcome(writer.client.query(`UPDATE "Listing" SET "priceXaf" = 1000 WHERE "bookId" = '${BOOK_IDS[0]}' AND "storeId" = '${SHOP_DOUALA}'`));
      await writer.client.query(write === 'done' ? 'COMMIT' : 'ROLLBACK');
      return { script: await ran, write };
    } finally {
      await Promise.all([writer, observer].map((s) => s.client.end()));
    }
  }

  const lockedCopy = `SELECT 1 FROM "Listing" WHERE "bookId" = '${BOOK_IDS[0]}' AND "storeId" = '${SHOP_DOUALA}' FOR UPDATE`;

  it('a copy written while it runs is in the works’ summaries: the write waits for it, then runs the new refresh', async () => {
    const run = pgRun(db);
    const holder = await session();
    const writer = await session();
    const observer = await session();
    const running = await db.query<{ pid: number }>('SELECT pg_backend_pid() AS "pid"');
    try {
      // A shop's uncommitted update holds the migration up part way (the foreign key it adds to "Store").
      await holder.client.query('BEGIN');
      await holder.client.query('UPDATE "Store" SET "name" = "name" WHERE "id" = $1', [SHOP_SUSPENDED]);
      const ran = outcome(db.query(migrationSql(MIGRATION)));
      await waiting(observer.client, running.rows[0]!.pid);
      const written = outcome(writer.client.query('UPDATE "Listing" SET "priceXaf" = 1000 WHERE "bookId" = $1 AND "storeId" = $2', [BOOK_IDS[0], SHOP_DOUALA]));
      await waiting(observer.client, writer.pid);
      await holder.client.query('COMMIT');
      expect({ script: await ran, write: await written }).toEqual({ script: 'done', write: 'done' });
    } finally {
      await Promise.all([holder, writer, observer].map((s) => s.client.end()));
    }
    const works = await storedWorks(run, BOOK_IDS);
    expect(works).toEqual(await recomputedWorks(run, BOOK_IDS));
    const all = (works.works as Array<{ workId: string; scope: string; minPriceXaf: number }>).find((w) => w.workId === BOOK_IDS[0] && w.scope === '*');
    expect(all!.minPriceXaf).toBe(1000);
  });

  it('a write that has read its book and locked its copy is waited for, never deadlocked with', async () => {
    const run = pgRun(db);
    const first = [`SELECT 1 FROM "Book" WHERE "id" = '${BOOK_IDS[0]}'`, lockedCopy];
    expect(await writeUnderWay(first, migrationSql(MIGRATION))).toEqual({ script: 'done', write: 'done' });
    expect(await storedWorks(run, BOOK_IDS)).toEqual(await recomputedWorks(run, BOOK_IDS));
  });

  it('a write that has only locked its copy (a cart’s hold) is waited for before any "Book" is locked', async () => {
    const run = pgRun(db);
    expect(await writeUnderWay([lockedCopy], migrationSql(MIGRATION))).toEqual({ script: 'done', write: 'done' });
    expect(await storedWorks(run, BOOK_IDS)).toEqual(await recomputedWorks(run, BOOK_IDS));
  });

  it('the rollback waits for a hold that has locked its copy and its shop, never deadlocked with it', async () => {
    const run = pgRun(db);
    await db.query(migrationSql(MIGRATION));
    await db.query(PRISMA_MIGRATIONS_TABLE);
    const rollback = readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8');
    const first = [lockedCopy, `SELECT 1 FROM "Store" WHERE "id" = '${SHOP_DOUALA}' FOR SHARE`];
    expect(await writeUnderWay(first, `BEGIN;\n${rollback}\nCOMMIT;`)).toEqual({ script: 'done', write: 'done' });
    expect(await storedSummary(run, BOOK_IDS)).toEqual(await recomputedSummary(run, BOOK_IDS));
  });
});
