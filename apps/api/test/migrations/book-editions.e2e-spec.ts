import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261202130000_book_editions (story 04-01) on the catalogue as epic 06 left it,
 * then its rollback: run on a scratch database of its own (`<test db>_editions_migration_test`,
 * created and dropped here), built by replaying every migration before it, so the shared test
 * database and its seed are never touched.
 */
const MIGRATION = '20261202130000_book_editions';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) =>
  readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
const before = readdirSync(`${PRISMA_DIR}migrations`, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name < MIGRATION)
  .map((entry) => entry.name)
  .sort();

/** Prisma's own bookkeeping table, as `migrate deploy` creates it: the rollback deletes its row. */
const PRISMA_MIGRATIONS_TABLE = `CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
  "id" VARCHAR(36) PRIMARY KEY, "checksum" VARCHAR(64) NOT NULL, "finished_at" TIMESTAMPTZ,
  "migration_name" VARCHAR(255) NOT NULL, "logs" TEXT, "rolled_back_at" TIMESTAMPTZ,
  "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(), "applied_steps_count" INTEGER NOT NULL DEFAULT 0)`;

function scratchUrl(): { url: string; admin: string; name: string } {
  const url = new URL(testDatabaseUrl());
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_editions_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const id = (n: number) =>
  `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const BOOK_COLUMNS = ['isbn', 'publisher', 'publishedYear', 'format', 'pages'];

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

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    // Epic 06's catalogue: a book with its whole reference (a hyphenated ISBN), one with none,
    // one with an ISBN only; two shops, four copies, one of them kept on a reader's shelf.
    await db.query(`
      INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES
        ('${id(1)}', 'page-237', 'Page 237', 'Bastos', now()),
        ('${id(2)}', 'feuillets', 'Feuillets', 'Mvog-Ada', now());
      INSERT INTO "Book" ("id", "slug", "title", "author", "isbn", "publisher", "publishedYear", "format", "pages", "updatedAt") VALUES
        ('${id(11)}', 'ville-cruelle', 'Ville cruelle', 'Eza Boto', '978-2-7087-0123-1', 'Présence Africaine', 1971, 'POCHE', 219, now()),
        ('${id(12)}', 'sans-reference', 'Sans référence', 'Anonyme', NULL, NULL, NULL, NULL, NULL, now()),
        ('${id(13)}', 'isbn-seul', 'ISBN seul', 'Auteur', '9782070360024', NULL, NULL, NULL, NULL, now());
      INSERT INTO "Listing" ("id", "bookId", "storeId", "priceXaf", "condition", "quantity", "updatedAt") VALUES
        ('${id(21)}', '${id(11)}', '${id(1)}', 2500, 'GOOD', 1, now()),
        ('${id(22)}', '${id(11)}', '${id(2)}', 4000, 'NEW', 2, now()),
        ('${id(23)}', '${id(12)}', '${id(1)}', 1500, 'ACCEPTABLE', 0, now()),
        ('${id(24)}', '${id(13)}', '${id(2)}', 3000, 'LIKE_NEW', 1, now());
      INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${id(31)}', 'Lectrice', 'lectrice@example.test', now());
      INSERT INTO "ShelfItem" ("userId", "listingId") VALUES ('${id(31)}', '${id(21)}');
    `);
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  const editions = async () =>
    (
      await db.query<{
        bookId: string;
        isbn: string | null;
        publisher: string | null;
        publishedYear: number | null;
        format: string | null;
        pages: number | null;
      }>(
        `SELECT "bookId", "isbn", "publisher", "publishedYear", "format"::text, "pages" FROM "BookEdition" ORDER BY "bookId"`,
      )
    ).rows;
  const bookColumns = async () =>
    (
      await db.query<{ column_name: string }>(
        `SELECT column_name FROM information_schema.columns WHERE table_name = 'Book' AND column_name = ANY($1) ORDER BY column_name`,
        [BOOK_COLUMNS],
      )
    ).rows.map((r) => r.column_name);
  const searchText = async (bookId: string) =>
    (
      await db.query<{ searchText: string }>(
        `SELECT "searchText" FROM "Book" WHERE "id" = $1`,
        [bookId],
      )
    ).rows[0]!.searchText;

  /** Runs the migration on `rows` added to the old shape, in a transaction rolled back after. */
  async function migrationWith(rows: string): Promise<unknown> {
    await db.query('BEGIN');
    try {
      await db.query(rows);
      await db.query(migrationSql(MIGRATION));
      return null;
    } catch (error) {
      return error;
    } finally {
      await db.query('ROLLBACK');
    }
  }

  it('an ISBN that is not 13 digits stops the migration, naming its book', async () => {
    const error = await migrationWith(
      `INSERT INTO "Book" ("id", "slug", "title", "author", "isbn", "updatedAt") VALUES ('${id(14)}', 'isbn-dix', 'ISBN dix', 'Auteur', '2-07-036002-4', now())`,
    );
    expect(String(error)).toMatch(
      /Books whose ISBN is not 13 digits: isbn-dix/,
    );
  });

  it('two ISBNs that are the same once normalised stop the migration, naming both books', async () => {
    const error = await migrationWith(
      `INSERT INTO "Book" ("id", "slug", "title", "author", "isbn", "updatedAt") VALUES ('${id(14)}', 'doublon', 'Doublon', 'Auteur', '9782708701231', now())`,
    );
    expect(String(error)).toMatch(
      /Books whose ISBNs are the same once normalised: doublon, ville-cruelle/,
    );
  });

  it('one edition per book, listings repointed, columns gone', async () => {
    await db.query(migrationSql(MIGRATION));

    expect(await editions()).toEqual([
      {
        bookId: id(11),
        isbn: '9782708701231',
        publisher: 'Présence Africaine',
        publishedYear: 1971,
        format: 'POCHE',
        pages: 219,
      },
      {
        bookId: id(12),
        isbn: null,
        publisher: null,
        publishedYear: null,
        format: null,
        pages: null,
      },
      {
        bookId: id(13),
        isbn: '9782070360024',
        publisher: null,
        publishedYear: null,
        format: null,
        pages: null,
      },
    ]);
    // Every copy names its own book's edition; none lost, the shelf row kept.
    const copies = await db.query<{ id: string; editionOfItsBook: boolean }>(
      `SELECT l."id", e."bookId" = l."bookId" AS "editionOfItsBook"
         FROM "Listing" l JOIN "BookEdition" e ON e."id" = l."editionId" ORDER BY l."id"`,
    );
    expect(copies.rows).toEqual(
      [21, 22, 23, 24].map((n) => ({ id: id(n), editionOfItsBook: true })),
    );
    const shelf = await db.query(`SELECT "listingId" FROM "ShelfItem"`);
    expect(shelf.rows).toEqual([{ listingId: id(21) }]);
    expect(await bookColumns()).toEqual([]);

    // Still searched by publisher and ISBN digits, accent- and case-free, now through the editions.
    expect(await searchText(id(11))).toBe(
      'ville cruelle eza boto presence africaine 9782708701231',
    );
    expect(await searchText(id(12))).toBe('sans reference anonyme');
    // An edition's publisher changes: the work's search text follows, in the same statement.
    await db.query(
      `UPDATE "BookEdition" SET "publisher" = 'Éditions Clé' WHERE "bookId" = $1`,
      [id(11)],
    );
    expect(await searchText(id(11))).toBe(
      'ville cruelle eza boto editions cle 9782708701231',
    );
    // A second edition of the work is searched too; removing it takes it out.
    await db.query(
      `INSERT INTO "BookEdition" ("id", "bookId", "isbn", "publisher", "updatedAt") VALUES ($1, $2, '9782266000000', 'Pocket', now())`,
      [id(41), id(11)],
    );
    expect(await searchText(id(11))).toBe(
      'ville cruelle eza boto editions cle 9782708701231 pocket 9782266000000',
    );
    await db.query(`DELETE FROM "BookEdition" WHERE "id" = $1`, [id(41)]);
    expect(await searchText(id(11))).toBe(
      'ville cruelle eza boto editions cle 9782708701231',
    );
  });

  it("an edition moved to another work takes its copies along and both works' search text follows", async () => {
    const moved = (
      await db.query<{ id: string }>(
        `SELECT "id" FROM "BookEdition" WHERE "bookId" = $1`,
        [id(13)],
      )
    ).rows[0]!.id;
    await db.query(`UPDATE "BookEdition" SET "bookId" = $1 WHERE "id" = $2`, [
      id(12),
      moved,
    ]);
    // The copy's bookId follows its edition (ON UPDATE CASCADE of the composite key).
    const copy = await db.query(
      `SELECT "bookId" FROM "Listing" WHERE "id" = $1`,
      [id(24)],
    );
    expect(copy.rows).toEqual([{ bookId: id(12) }]);
    expect(await searchText(id(12))).toBe(
      'sans reference anonyme 9782070360024',
    );
    expect(await searchText(id(13))).toBe('isbn seul auteur');
    // And back, as it was.
    await db.query(`UPDATE "BookEdition" SET "bookId" = $1 WHERE "id" = $2`, [
      id(13),
      moved,
    ]);
    expect(await searchText(id(13))).toBe('isbn seul auteur 9782070360024');
    expect(await searchText(id(12))).toBe('sans reference anonyme');
  });

  it('two transactions adding editions of one work at once: the search text keeps both', async () => {
    const other = new pg.Client({ connectionString: scratch.url });
    await other.connect();
    try {
      await db.query('BEGIN');
      await db.query(
        `INSERT INTO "BookEdition" ("id", "bookId", "publisher", "updatedAt") VALUES ($1, $2, 'Bravo', now())`,
        [id(44), id(12)],
      );
      // The second writer waits for the first's lock on the work…
      const second = other.query(
        `INSERT INTO "BookEdition" ("id", "bookId", "publisher", "updatedAt") VALUES ($1, $2, 'Charlie', now())`,
        [id(45), id(12)],
      );
      for (let i = 0; i < 100; i++) {
        const waiting = await db.query(
          `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%Charlie%'`,
        );
        if (waiting.rowCount) break;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      // …and computes once the first is committed: it sees Bravo.
      await db.query('COMMIT');
      await second;
      expect(await searchText(id(12))).toBe(
        'sans reference anonyme bravo charlie',
      );
    } finally {
      await db.query(`DELETE FROM "BookEdition" WHERE "id" IN ($1, $2)`, [
        id(44),
        id(45),
      ]);
      await other.end();
    }
    expect(await searchText(id(12))).toBe('sans reference anonyme');
  });

  it('a listing cannot mix work and edition', async () => {
    const editionOf13 = (
      await db.query<{ id: string }>(
        `SELECT "id" FROM "BookEdition" WHERE "bookId" = $1`,
        [id(13)],
      )
    ).rows[0]!.id;
    await expect(
      db.query(
        `INSERT INTO "Listing" ("id", "bookId", "editionId", "storeId", "priceXaf", "condition", "quantity", "updatedAt")
         VALUES ($1, $2, $3, $4, 2000, 'GOOD', 1, now())`,
        [id(25), id(11), editionOf13, id(1)],
      ),
    ).rejects.toThrow(/Listing_editionId_bookId_fkey/);
    await expect(
      db.query(`UPDATE "Listing" SET "editionId" = $1 WHERE "id" = $2`, [
        editionOf13,
        id(21),
      ]),
    ).rejects.toThrow(/Listing_editionId_bookId_fkey/);
    // No copy without an edition.
    await expect(
      db.query(
        `INSERT INTO "Listing" ("id", "bookId", "storeId", "priceXaf", "condition", "quantity", "updatedAt")
         VALUES ($1, $2, $3, 2000, 'GOOD', 1, now())`,
        [id(26), id(11), id(1)],
      ),
    ).rejects.toThrow(/editionId/);
  });

  it('two editions cannot share an ISBN', async () => {
    await expect(
      db.query(
        `INSERT INTO "BookEdition" ("id", "bookId", "isbn", "updatedAt") VALUES ($1, $2, '9782070360024', now())`,
        [id(42), id(12)],
      ),
    ).rejects.toThrow(/BookEdition_isbn_key/);
    // ISBN-13 digits only, and the bounds the book's columns had.
    await expect(
      db.query(
        `INSERT INTO "BookEdition" ("id", "bookId", "isbn", "updatedAt") VALUES ($1, $2, '978-2-07-036002-4', now())`,
        [id(42), id(12)],
      ),
    ).rejects.toThrow(/BookEdition_isbn_13/);
    await expect(
      db.query(
        `INSERT INTO "BookEdition" ("id", "bookId", "pages", "updatedAt") VALUES ($1, $2, 0, now())`,
        [id(42), id(12)],
      ),
    ).rejects.toThrow(/BookEdition_pages_range/);
  });

  it('the rollback folds the editions back into the books, and refuses a work with two', async () => {
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES
        (gen_random_uuid()::text, 'stub', now(), $1, 1), (gen_random_uuid()::text, 'stub', now(), $2, 1)`,
      [MIGRATION, before[before.length - 1]],
    );
    const rollback = readFileSync(
      `${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`,
      'utf8',
    );

    // Lossy once a work has two editions: refused, nothing changed.
    await db.query(
      `INSERT INTO "BookEdition" ("id", "bookId", "publisher", "updatedAt") VALUES ($1, $2, 'Pocket', now())`,
      [id(43), id(11)],
    );
    await db.query('BEGIN');
    await expect(db.query(rollback)).rejects.toThrow(/two or more editions/);
    await db.query('ROLLBACK');
    expect(await bookColumns()).toEqual([]);
    await db.query(`DELETE FROM "BookEdition" WHERE "id" = $1`, [id(43)]);

    await db.query('BEGIN');
    await db.query(rollback);
    await db.query('COMMIT');
    const recorded = await db.query(
      `SELECT "migration_name" FROM "_prisma_migrations" ORDER BY "migration_name"`,
    );
    expect(recorded.rows).toEqual([
      { migration_name: before[before.length - 1] },
    ]);
    expect(await bookColumns()).toEqual([...BOOK_COLUMNS].sort());
    const books = await db.query(
      `SELECT "id", "isbn", "publisher", "publishedYear", "format"::text, "pages", "searchText" FROM "Book" ORDER BY "id"`,
    );
    expect(books.rows).toEqual([
      {
        id: id(11),
        isbn: '9782708701231',
        publisher: 'Éditions Clé',
        publishedYear: 1971,
        format: 'POCHE',
        pages: 219,
        searchText: 'ville cruelle eza boto editions cle 9782708701231',
      },
      {
        id: id(12),
        isbn: null,
        publisher: null,
        publishedYear: null,
        format: null,
        pages: null,
        searchText: 'sans reference anonyme',
      },
      {
        id: id(13),
        isbn: '9782070360024',
        publisher: null,
        publishedYear: null,
        format: null,
        pages: null,
        searchText: 'isbn seul auteur 9782070360024',
      },
    ]);
    const tables = await db.query(
      `SELECT 1 FROM information_schema.tables WHERE table_name = 'BookEdition'`,
    );
    expect(tables.rows).toEqual([]);
    const listings = await db.query(`SELECT count(*)::int AS n FROM "Listing"`);
    expect(listings.rows[0].n).toBe(4);

    // And the migration applies again on the rolled-back database.
    await db.query(migrationSql(MIGRATION));
    expect(await editions()).toHaveLength(3);
  });
});
