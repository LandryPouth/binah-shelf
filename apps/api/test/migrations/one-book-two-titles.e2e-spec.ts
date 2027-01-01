import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';
import { pgRun, recomputedSummary, recomputedWorks, storedSummary, storedWorks } from '../fixtures/stock-summary.js';

/**
 * Migrations 20261231213000_title_alias_source_owner, 20261231213100_title_vouchers_and_found_books
 * and 20261231213200_one_book_two_titles (story 15-12): the titles a sure link already pairs are
 * joined (a draft's title is no vote), the editions never looked up are queued,
 * the rollback gives back 15-11's functions word for word (an `OWNER` title becomes a catalogue
 * match), and they apply again. Under writes they wait their turn; a reader is never blocked. Then
 * 20270101000100_owner_link_any_volume (story 15-16): the owner's link alone skips the volume rule. On a
 * scratch database of its own (`<test db>_pairs_migration_test`), a fresh one per test.
 */
const ENUM = '20261231213000_title_alias_source_owner';
const COLUMNS = '20261231213100_title_vouchers_and_found_books';
const MIGRATION = '20261231213200_one_book_two_titles';
const ANY_VOLUME = '20270101000100_owner_link_any_volume';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) => readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
const rollbackFile = (name: string) => `${PRISMA_DIR}rollbacks/${name}.down.sql`;
const before = readdirSync(`${PRISMA_DIR}migrations`, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name < ENUM)
  .map((entry) => entry.name)
  .sort();

const PRISMA_MIGRATIONS_TABLE = `CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
  "id" VARCHAR(36) PRIMARY KEY, "checksum" VARCHAR(64) NOT NULL, "finished_at" TIMESTAMPTZ,
  "migration_name" VARCHAR(255) NOT NULL, "logs" TEXT, "rolled_back_at" TIMESTAMPTZ,
  "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(), "applied_steps_count" INTEGER NOT NULL DEFAULT 0)`;

function scratchUrl(): { url: string; admin: string; name: string } {
  const url = new URL(testDatabaseUrl());
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_pairs_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const id = (kind: number, n: number) => `00000000-0000-4000-8000-${String(kind * 1000 + n).padStart(12, '0')}`;
const SHOP_DOUALA = id(1, 1);
const SHOP_YAOUNDE = id(1, 2);
const ADMIN = id(5, 1);

/** [title, author, language] */
const BOOKS: Array<[string, string, string]> = [
  ['Une vie de boy', 'Ferdinand Oyono', 'fr'],
  ['Houseboy', 'Ferdinand Oyono', 'en'],
  ['Le Vieux Nègre', 'Ferdinand Oyono', 'fr'],
  ['The Old Man and the Medal', 'Oyono, Ferdinand', 'en'],
  ['L’Aventure ambiguë', 'Cheikh Hamidou Kane', 'fr'],
  ['Ambiguous Adventure', 'Cheikh Hamidou Kane', 'en'],
  ['Ville cruelle', 'Eza Boto', 'fr'],
  ['Cruel Town', 'Eza Boto', 'en'],
  ['Deep Work', 'Cal Newport', 'de'],
];
const BOOK_IDS = BOOKS.map((_, n) => id(2, n + 1));
const EDITION = (n: number) => id(3, n);
/** By book number: its ISBN, and its lookup state before the migration. */
const ISBNS: Record<number, { isbn: string; status?: 'FOUND' | 'NONE' }> = {
  1: { isbn: '9780000000019' },
  2: { isbn: '9780000000026' },
  5: { isbn: '9780000000057', status: 'FOUND' },
  6: { isbn: '9780000000064', status: 'NONE' },
  8: { isbn: '9780000000088', status: 'FOUND' },
  9: { isbn: '9780000000095' },
};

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

  let alias = 0;
  /** A title `title` given to the book number `n`, typed by the shops `shops` (none: an open source's). */
  async function giveTitle(n: number, title: string, language: string, source: string, shops: string[] = [], removed = false): Promise<void> {
    const aliasId = id(6, ++alias);
    await db.query(
      `INSERT INTO "BookTitleAlias" ("id", "bookId", "title", "language", "source", "sourceRef", "removedAt", "removedBy")
       VALUES ($1, $2, $3, $4, $5::"BookTitleAliasSource", $6, $7::timestamp, $8::uuid)`,
      [aliasId, BOOK_IDS[n - 1], title, language, source, source === 'OPEN_LIBRARY' ? '/books/OL1M' : null, removed ? '2026-11-02 10:00:00' : null, removed ? ADMIN : null],
    );
    for (const shop of shops) await db.query(`INSERT INTO "BookTitleAliasVoucher" ("aliasId", "storeId") VALUES ($1, $2)`, [aliasId, shop]);
  }

  let listing = 0;
  const copy = (n: number, store: string, price = 2500, reserved = 0) =>
    db.query(
      `INSERT INTO "Listing" ("id", "bookId", "editionId", "storeId", "priceXaf", "condition", "quantity", "reservedQuantity", "status", "publishedAt", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, 'GOOD', 1, $6, 'PUBLISHED', now(), '2026-11-01 10:00:00', now())`,
      [id(4, ++listing), BOOK_IDS[n - 1], EDITION(n), store, price, reserved],
    );

  /** Every function and trigger of the public schema, word for word, and every index. */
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
  const editions = async () =>
    (await db.query(`SELECT "id", "titleLinksStatus"::text AS "status", "titleLinksCheckedAt" IS NULL AS "undated" FROM "BookEdition" ORDER BY "id"`)).rows as Array<{
      id: string;
      status: string | null;
      undated: boolean;
    }>;
  const books = async () => (await db.query(`SELECT "id", "title", "author", "language", "rayon", "updatedAt" FROM "Book" ORDER BY "id"`)).rows;
  /** The works (`workId`) of the books numbered `numbers`. */
  async function worksOf(...numbers: number[]): Promise<string[]> {
    const { rows } = await db.query<{ id: string; workId: string }>(`SELECT "id", "workId" FROM "Book"`);
    const byId = new Map(rows.map((row) => [row.id, row.workId]));
    return numbers.map((n) => byId.get(BOOK_IDS[n - 1]!)!);
  }

  const up = async () => {
    await db.query(migrationSql(ENUM));
    await db.query(migrationSql(COLUMNS));
    await db.query(migrationSql(MIGRATION));
  };
  const columns = async () =>
    (await db.query(`SELECT "column_name" AS "name" FROM information_schema.columns WHERE "column_name" IN ('publishedAt', 'foundBookIds') AND "table_name" IN ('BookTitleAliasVoucher', 'BookRequest') ORDER BY 1`)).rows.map(
      (row) => (row as { name: string }).name,
    );

  beforeEach(async () => {
    alias = 0;
    listing = 0;
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(
      `INSERT INTO "Store" ("id", "slug", "name", "district", "city", "status", "updatedAt") VALUES
         ('${SHOP_DOUALA}', 'douala', 'Douala', 'Akwa', 'DOUALA', 'APPROVED', now()),
         ('${SHOP_YAOUNDE}', 'yaounde', 'Yaoundé', 'Bastos', 'YAOUNDE', 'APPROVED', now())`,
    );
    for (const [i, [title, author, language]] of BOOKS.entries()) {
      const n = i + 1;
      await db.query(
        `INSERT INTO "Book" ("id", "slug", "title", "author", "language", "rayon", "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $5, 'ROMANS', $6::timestamp, $6::timestamp)`,
        [BOOK_IDS[i], `livre-${n}`, title, author, language, `2026-10-0${n} 10:00:00`],
      );
      const { isbn = null, status = null } = ISBNS[n] ?? {};
      await db.query(
        `INSERT INTO "BookEdition" ("id", "bookId", "isbn", "titleLinksStatus", "titleLinksCheckedAt", "updatedAt")
         VALUES ($1, $2, $3, $4::"TitleLinksStatus", CASE WHEN $4 IS NULL THEN NULL ELSE '2026-11-01'::timestamp END, now())`,
        [EDITION(n), BOOK_IDS[i], isbn, status],
      );
    }
    // Sure before the migration: a source's link (1 and 2), two shops' (3 and 4). Not sure: one shop (5 and 6), a removed one (7 and 8).
    await giveTitle(1, 'Houseboy', 'en', 'OPEN_LIBRARY');
    await giveTitle(3, 'The Old Man and the Medal', 'en', 'SELLER', [SHOP_DOUALA]);
    await giveTitle(4, 'Le Vieux Nègre', 'fr', 'SELLER', [SHOP_YAOUNDE]);
    await giveTitle(5, 'Ambiguous Adventure', 'en', 'SELLER', [SHOP_DOUALA]);
    await giveTitle(7, 'Cruel Town', 'en', 'OPEN_LIBRARY');
    await giveTitle(8, 'Ville cruelle', 'fr', 'SELLER', [], true);
    // Found by the previous code beside a catalogue match (8): perhaps an answer it dropped.
    await giveTitle(8, 'Grausame Stadt', 'de', 'CATALOGUE_MATCH');
    await copy(1, SHOP_DOUALA, 3500, 1);
    await copy(2, SHOP_YAOUNDE, 2500);
    await copy(3, SHOP_DOUALA);
    await copy(4, SHOP_YAOUNDE);
    await copy(7, SHOP_DOUALA);
    await copy(8, SHOP_YAOUNDE);
  });

  afterEach(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('joins the pairs already sure, queues every French or English edition with an ISBN, rolls back to 15-11 and applies again', async () => {
    const run = pgRun(db);
    const booksBefore = await books();
    const codeBefore = await code();
    const worksBefore = await storedWorks(run, BOOK_IDS);
    const offersBefore = await storedSummary(run, BOOK_IDS);
    expect(await worksOf(1, 2, 3, 4)).toEqual(BOOK_IDS.slice(0, 4));

    await up();
    const [one, two, three, four, five, six, seven, eight] = await worksOf(1, 2, 3, 4, 5, 6, 7, 8);
    expect([two, four]).toEqual([one, three]);
    expect(new Set([one, three, five, six, seven, eight]).size).toBe(6);
    const applied = await storedWorks(run, BOOK_IDS);
    expect(applied).toEqual(await recomputedWorks(run, BOOK_IDS));
    // Nothing else moved: the books (their dates too), the copies and the per-book summaries.
    expect(await books()).toEqual(booksBefore);
    expect(await storedSummary(run, BOOK_IDS)).toEqual(offersBefore);
    // Queued: the French and English editions with an ISBN never looked up; the German one and the looked-up ones not.
    // Queued again: the found one beside a catalogue match (8), not the one found without (5).
    expect((await editions()).filter((e) => e.status === 'UNKNOWN' && e.undated).map((e) => e.id)).toEqual([EDITION(1), EDITION(2), EDITION(8)]);
    expect((await editions()).filter((e) => e.status !== 'UNKNOWN').map((e) => e.status)).toEqual([null, null, 'FOUND', 'NONE', null, null]);

    // The rollback, with an OWNER title written by hand (15-16's).
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES
        (gen_random_uuid()::text, 'stub', now(), $1, 1), (gen_random_uuid()::text, 'stub', now(), $2, 1), (gen_random_uuid()::text, 'stub', now(), $3, 1)`,
      [ENUM, MIGRATION, COLUMNS],
    );
    // The one shop's title of book 5 is now the owner's: paired.
    await db.query(`DELETE FROM "BookTitleAlias" WHERE "bookId" = $1 AND "source" = 'SELLER'`, [BOOK_IDS[4]]);
    await db.query(
      `INSERT INTO "BookTitleAlias" ("id", "bookId", "title", "language", "source") VALUES (gen_random_uuid(), $1, 'Ambiguous Adventure', 'en', 'OWNER')`,
      [BOOK_IDS[4]],
    );
    expect((await worksOf(5, 6))[1]).toBe(five);
    await db.query(readFileSync(rollbackFile(MIGRATION), 'utf8'));
    await db.query(readFileSync(rollbackFile(COLUMNS), 'utf8'));
    await db.query(readFileSync(rollbackFile(ENUM), 'utf8'));
    expect(await columns()).toEqual([]);
    expect(await code()).toEqual(codeBefore);
    expect(await storedWorks(run, BOOK_IDS)).toEqual(worksBefore);
    expect(await books()).toEqual(booksBefore);
    expect((await db.query(`SELECT "source"::text AS "source" FROM "BookTitleAlias" WHERE "bookId" = $1`, [BOOK_IDS[4]])).rows).toEqual([{ source: 'CATALOGUE_MATCH' }]);
    expect((await db.query(`SELECT "migration_name" FROM "_prisma_migrations"`)).rows).toEqual([{ migration_name: ENUM }]);
    // A write of the previous code needs nothing of it.
    await db.query(`UPDATE "Listing" SET "priceXaf" = "priceXaf" + 1`);
    await db.query(`UPDATE "Listing" SET "priceXaf" = "priceXaf" - 1`);

    // And it applies again, from the data as it is.
    await up();
    expect(await storedWorks(run, BOOK_IDS)).toEqual(applied);
  });

  it(`${ANY_VOLUME}: the owner’s link joins two volumes, a source’s never; its rollback gives back 15-12’s function word for word; it applies again`, async () => {
    const run = pgRun(db);
    const [tome, volume] = [id(2, 30), id(2, 31)];
    for (const [bookId, slug, title, language] of [[tome, 'tome', 'La Saga, tome 1', 'fr'], [volume, 'volume', 'The Saga, volume 2', 'en']]) {
      await db.query(`INSERT INTO "Book" ("id", "slug", "title", "author", "language", "rayon", "updatedAt") VALUES ($1, $2, $3, 'Mongo Beti', $4, 'ROMANS', now())`, [bookId, slug, title, language]);
    }
    const works = async () => {
      const { rows } = await db.query<{ workId: string }>(`SELECT "workId" FROM "Book" WHERE "id" = ANY ($1::uuid[])`, [[tome, volume]]);
      return new Set(rows.map((row) => row.workId)).size;
    };
    /** The recomputation states the rule with the migration applied. */
    const recomputed = async () => expect(await storedWorks(run, [tome, volume])).toEqual(await recomputedWorks(run, [tome, volume]));
    await up();
    const before12 = await code();
    await db.query(`INSERT INTO "BookTitleAlias" ("id", "bookId", "title", "language", "source", "sourceRef") VALUES (gen_random_uuid(), $1, 'The Saga, volume 2', 'en', 'OPEN_LIBRARY', '/books/OL1M')`, [tome]);
    await db.query(`INSERT INTO "BookTitleAlias" ("id", "bookId", "title", "language", "source") VALUES (gen_random_uuid(), $1, 'La Saga, tome 1', 'fr', 'OWNER')`, [volume]);
    expect(await works(), 'before: nobody joins two volumes').toBe(2);

    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES (gen_random_uuid()::text, 'stub', now(), $1, 1)`, [ANY_VOLUME]);
    await db.query(migrationSql(ANY_VOLUME));
    expect(await works(), 'the migration regroups the owner’s').toBe(1);
    await recomputed();

    await db.query(readFileSync(rollbackFile(ANY_VOLUME), 'utf8'));
    expect(await code()).toEqual(before12);
    expect(await works(), 'rolled back').toBe(2);
    expect((await db.query(`SELECT "migration_name" FROM "_prisma_migrations"`)).rows).toEqual([]);

    await db.query(migrationSql(ANY_VOLUME));
    expect(await works(), 'applied again').toBe(1);
    await recomputed();
    // The owner's row gone, the source's alone does not hold the two volumes.
    await db.query(`DELETE FROM "BookTitleAlias" WHERE "bookId" = $1`, [volume]);
    expect(await works()).toBe(2);
    await recomputed();
  });

  it('the columns’ rollback refuses to run while the pair functions read "publishedAt", with a plain psql too', async () => {
    await up();
    await db.query(PRISMA_MIGRATIONS_TABLE);
    const psql = spawnSync('psql', ['--no-psqlrc', '-f', rollbackFile(COLUMNS), scratch.url], { encoding: 'utf8' });
    expect(psql.error).toBeUndefined();
    expect(psql.stderr).toContain(`Run ${MIGRATION}.down.sql first`);
    expect(await columns()).toEqual(['foundBookIds', 'publishedAt']);
    // A book can still be named and written.
    await db.query(`INSERT INTO "Book" ("id", "slug", "title", "author", "language", "rayon", "updatedAt") VALUES ($1, 'after', 'Cruel Town', 'Eza Boto', 'en', 'ROMANS', now())`, [id(2, 20)]);
  });

  it('a request found before the migration is recorded as found with its own printing; an open one with none', async () => {
    await db.query(`INSERT INTO "User" ("id", "email", "name", "updatedAt") VALUES ($1, 'reader@example.com', 'Reader', now())`, [id(7, 1)]);
    const request = (n: number, status: 'OPEN' | 'FOUND') =>
      db.query(
        `INSERT INTO "BookRequest" ("id", "userId", "title", "city", "status", "expiresAt", "bookId", "foundAt", "foundShops", "foundPriceXaf")
         VALUES ($1, $2, 'Une vie de boy', 'DOUALA', $3::"BookRequestStatus", now() + interval '10 days', $4, $5::timestamp, $6, $7)`,
        [id(8, n), id(7, 1), status, BOOK_IDS[0], ...(status === 'FOUND' ? ['2026-11-02 10:00:00', 2, 2500] : [null, null, null])],
      );
    await request(1, 'FOUND');
    await request(2, 'OPEN');
    await up();
    const { rows } = await db.query(`SELECT "id", "foundBookIds"::text[] AS "found" FROM "BookRequest" ORDER BY "id"`);
    expect(rows).toEqual([{ id: id(8, 1), found: [BOOK_IDS[0]] }, { id: id(8, 2), found: [] }]);
  });

  it('a title a shop typed on a draft only is no vote; one on a published copy, or whose copy is gone, is', async () => {
    const run = pgRun(db);
    // A second shop's claim of 5 and 6's link, carried by a draft: the first shop's claim has no copy any more.
    await db.query(
      `INSERT INTO "Listing" ("id", "bookId", "editionId", "storeId", "priceXaf", "condition", "quantity", "status", "publishedAt", "updatedAt")
       VALUES ($1, $2, $3, $4, 1000, 'GOOD', 1, 'DRAFT', NULL, now())`,
      [id(4, 90), BOOK_IDS[5], EDITION(6), SHOP_YAOUNDE],
    );
    await giveTitle(6, 'L’Aventure ambiguë', 'fr', 'SELLER', [SHOP_YAOUNDE]);
    await db.query(`INSERT INTO "BookTitleAliasClaim" ("aliasId", "listingId", "storeId") VALUES ($1, $2, $3)`, [id(6, alias), id(4, 90), SHOP_YAOUNDE]);
    await up();
    expect((await worksOf(5, 6))[1]).not.toBe((await worksOf(5))[0]);
    expect(await columns()).toEqual(['foundBookIds', 'publishedAt']);
    const votes = await db.query(`SELECT "storeId", "publishedAt" IS NOT NULL AS "vote" FROM "BookTitleAliasVoucher" WHERE "aliasId" = $1`, [id(6, alias)]);
    expect(votes.rows).toEqual([{ storeId: SHOP_YAOUNDE, vote: false }]);
    expect((await db.query(`SELECT count(*)::int AS "n" FROM "BookTitleAliasVoucher" WHERE "publishedAt" = "createdAt"`)).rows[0]).toEqual({ n: 3 });
    expect(await storedWorks(run, BOOK_IDS)).toEqual(await recomputedWorks(run, BOOK_IDS));
  });

  it('the code of 15-13 writes on the migrated database: a new printing, a corrected title, a title typed join and part', async () => {
    const run = pgRun(db);
    await up();
    await db.query(`UPDATE "Book" SET "title" = 'Ambiguous' WHERE "id" = $1`, [BOOK_IDS[5]]);
    await db.query(`UPDATE "Book" SET "title" = 'Ambiguous Adventure' WHERE "id" = $1`, [BOOK_IDS[5]]);
    // A second shop types the link of 5 and 6, on the other book.
    await giveTitle(6, 'L’Aventure ambiguë', 'fr', 'SELLER', [SHOP_YAOUNDE]);
    expect((await worksOf(5, 6))[1]).toBe((await worksOf(5))[0]);
    await db.query(`DELETE FROM "BookTitleAliasVoucher" WHERE "storeId" = $1 AND "aliasId" IN (SELECT "id" FROM "BookTitleAlias" WHERE "bookId" = $2)`, [SHOP_YAOUNDE, BOOK_IDS[5]]);
    expect((await worksOf(5, 6))[1]).not.toBe((await worksOf(5))[0]);
    expect(await storedWorks(run, BOOK_IDS)).toEqual(await recomputedWorks(run, BOOK_IDS));
    await db.query(`UPDATE "Listing" SET "priceXaf" = 100 WHERE "bookId" = $1`, [BOOK_IDS[1]]);
    expect(await storedWorks(run, BOOK_IDS)).toEqual(await recomputedWorks(run, BOOK_IDS));
    expect(await storedSummary(run, BOOK_IDS)).toEqual(await recomputedSummary(run, BOOK_IDS));
    await db.query(`DELETE FROM "Listing" WHERE "bookId" = $1`, [BOOK_IDS[0]]);
    await db.query(`DELETE FROM "Book" WHERE "id" = $1`, [BOOK_IDS[0]]);
    expect(await storedWorks(run, BOOK_IDS.slice(1))).toEqual(await recomputedWorks(run, BOOK_IDS.slice(1)));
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
   * A write under way when `script` starts: its first statements run, `script` waits for it, a
   * reader still reads, then the write ends with `last`. Answers how both ended.
   */
  async function writeUnderWay(first: string[], last: string, script: () => string): Promise<{ script: string; write: string }> {
    const [writer, observer, reader] = await Promise.all([session(), session(), session()]);
    const running = await db.query<{ pid: number }>('SELECT pg_backend_pid() AS "pid"');
    try {
      await writer.client.query('BEGIN');
      for (const statement of first) await writer.client.query(statement);
      const ran = outcome(db.query(script()));
      await waiting(observer.client, running.rows[0]!.pid);
      await reader.client.query(`SET statement_timeout = '1s'`);
      expect((await reader.client.query('SELECT count(*)::int AS "n" FROM "Book" JOIN "Listing" ON "Listing"."bookId" = "Book"."id"')).rows[0].n).toBe(6);
      const write = await outcome(writer.client.query(last));
      await writer.client.query(write === 'done' ? 'COMMIT' : 'ROLLBACK');
      return { script: await ran, write };
    } finally {
      await Promise.all([writer, observer, reader].map((s) => s.client.end()));
    }
  }

  const lockedCopy = `SELECT 1 FROM "Listing" WHERE "bookId" = '${BOOK_IDS[0]}' FOR UPDATE`;

  it.each<[string, string[], string]>([
    ['a stock write', [lockedCopy, `SELECT 1 FROM "Store" WHERE "id" = '${SHOP_DOUALA}' FOR SHARE`], `UPDATE "Listing" SET "priceXaf" = 1000 WHERE "bookId" = '${BOOK_IDS[0]}'`],
    [
      'an edit (the edition, then its copy)',
      [`SELECT 1 FROM "BookEdition" WHERE "id" = '${EDITION(1)}' FOR UPDATE`, lockedCopy],
      `UPDATE "Book" SET "title" = 'Une vie de boy !' WHERE "id" = '${BOOK_IDS[0]}'`,
    ],
    [
      'a publish (its edition, the work’s key, then its book and its copy)',
      [`SELECT 1 FROM "BookEdition" WHERE "id" = '${EDITION(1)}' FOR KEY SHARE`, `SELECT public.binah_lock_works(ARRAY['${BOOK_IDS[0]}']::uuid[], NULL, NULL)`],
      `SELECT 1 FROM "Book" WHERE "id" = '${BOOK_IDS[0]}' FOR UPDATE; UPDATE "Listing" SET "quantity" = 3 WHERE "bookId" = '${BOOK_IDS[0]}'`,
    ],
  ])('%s under way is waited for and not lost; readers are not blocked', async (_, first, last) => {
    const run = pgRun(db);
    await db.query(migrationSql(ENUM));
    await db.query(migrationSql(COLUMNS));
    expect(await writeUnderWay(first, last, () => migrationSql(MIGRATION))).toEqual({ script: 'done', write: 'done' });
    expect(await storedWorks(run, BOOK_IDS)).toEqual(await recomputedWorks(run, BOOK_IDS));
    expect(await storedSummary(run, BOOK_IDS)).toEqual(await recomputedSummary(run, BOOK_IDS));
  });

  it('a transaction that reads the books does not hold the migration up', async () => {
    const reader = await session();
    try {
      await reader.client.query('BEGIN');
      await reader.client.query('SELECT * FROM "Book" JOIN "Listing" ON "Listing"."bookId" = "Book"."id" JOIN "BookTitleAlias" a ON a."bookId" = "Book"."id"');
      await db.query(`SET statement_timeout = '8s'`);
      await up();
      await reader.client.query('COMMIT');
    } finally {
      await reader.client.end();
    }
  });

  it('the rollback waits for a hold under way, and run with a plain psql it applies nothing when it cannot finish', async () => {
    const run = pgRun(db);
    await up();
    await db.query(PRISMA_MIGRATIONS_TABLE);
    const applied = { code: await code(), works: await storedWorks(run, BOOK_IDS) };
    // A plain `psql -f`, no `-1` and no ON_ERROR_STOP, while another session holds the copies past the rollback's patience.
    const holder = await session();
    try {
      await holder.client.query('BEGIN');
      await holder.client.query(lockedCopy);
      const psql = spawnSync('psql', ['--no-psqlrc', '-f', rollbackFile(MIGRATION), scratch.url], { encoding: 'utf8' });
      expect(psql.error).toBeUndefined();
      expect(psql.stderr).toContain('lock timeout');
    } finally {
      await holder.client.query('ROLLBACK');
      await holder.client.end();
    }
    expect({ code: await code(), works: await storedWorks(run, BOOK_IDS) }).toEqual(applied);
    const hold = await writeUnderWay(
      [lockedCopy, `SELECT 1 FROM "Store" WHERE "id" = '${SHOP_DOUALA}' FOR SHARE`],
      `UPDATE "Listing" SET "priceXaf" = 1000 WHERE "bookId" = '${BOOK_IDS[0]}'`,
      () => readFileSync(rollbackFile(MIGRATION), 'utf8'),
    );
    expect(hold).toEqual({ script: 'done', write: 'done' });
    expect(await storedSummary(run, BOOK_IDS)).toEqual(await recomputedSummary(run, BOOK_IDS));
    expect((await worksOf(1, 2))[0]).not.toBe((await worksOf(1, 2))[1]);
  });
});
