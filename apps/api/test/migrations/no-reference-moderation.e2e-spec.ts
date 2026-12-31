import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { Prisma } from '../../src/generated/prisma/client.js';
import { bookOffers, cte, inStockCopies, inStockCopyDetails } from '../../src/catalog/in-stock-copies.js';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261206110000_no_reference_moderation (story 04-08): book sheets are no longer
 * reviewed. Rows are written in the moderated schema, the migration runs, the rows are read back;
 * then the rollback runs and the migration applies again. On a scratch database of its own
 * (`<test db>_moderation_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20261206110000_no_reference_moderation';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) => readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
const before = readdirSync(`${PRISMA_DIR}migrations`, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name < MIGRATION)
  .map((entry) => entry.name)
  .sort();
const after = readdirSync(`${PRISMA_DIR}migrations`, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name > MIGRATION)
  .map((entry) => entry.name)
  .sort();

const PRISMA_MIGRATIONS_TABLE = `CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
  "id" VARCHAR(36) PRIMARY KEY, "checksum" VARCHAR(64) NOT NULL, "finished_at" TIMESTAMPTZ,
  "migration_name" VARCHAR(255) NOT NULL, "logs" TEXT, "rolled_back_at" TIMESTAMPTZ,
  "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(), "applied_steps_count" INTEGER NOT NULL DEFAULT 0)`;

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ADMIN = id(1);
const SHOP = id(2);
// Works.
const W_PENDING = id(101); // pending work, pending edition with copies
const W_REFUSED_EMPTY = id(102); // refused work, refused edition without copy
const W_APPROVED = id(103); // approved work: an approved edition and a refused one without copy
const W_REFUSED_DRAFT = id(104); // refused work, refused edition with a draft (its refused ISBN set aside)
const W_REFUSED_WITHDRAWN = id(105); // refused work, refused edition with a withdrawn copy
const W_HOLDER = id(106); // approved work, an approved edition with an ISBN
const W_PENDING_TWO = id(107); // pending work: a pending edition and a refused one without copy
const W_ONLY_REFUSED = id(108); // approved work whose only edition is refused without copy
// Editions.
const E_PENDING = id(201);
const E_REFUSED_EMPTY = id(202);
const E_APPROVED = id(203);
const E_REFUSED_SIBLING = id(204);
const E_REFUSED_DRAFT = id(205);
const E_REFUSED_WITHDRAWN = id(206);
const E_HOLDER = id(207);
const E_PENDING_TWO_A = id(208);
const E_PENDING_TWO_B = id(209);
const E_ONLY_REFUSED = id(210);
// Copies.
const L_PENDING_PUBLISHED = id(301);
const L_PENDING_DRAFT = id(302);
const L_PENDING_WITHDRAWN = id(303);
const L_REFUSED_DRAFT = id(304);
const L_REFUSED_WITHDRAWN = id(305);

const ISBN_PENDING = '9780000000011';
const ISBN_REFUSED_EMPTY = '9780000000028';
const ISBN_REFUSED_DRAFT = '9780000000035';
const ISBN_REFUSED_WITHDRAWN = '9780000000042';
const ISBN_HOLDER = '9780000000059';

function scratchUrl(): { url: string; admin: string; name: string } {
  const url = new URL(testDatabaseUrl());
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_moderation_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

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

  const ids = async (table: string) =>
    (await db.query<{ id: string }>(`SELECT "id" FROM "${table}" ORDER BY "id"`)).rows.map((row) => row.id);
  const columns = async (table: string) =>
    (await db.query<{ column_name: string }>(`SELECT column_name FROM information_schema.columns WHERE table_name = $1 ORDER BY column_name`, [table])).rows.map(
      (row) => row.column_name,
    );

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));

    await db.query(`
      INSERT INTO "User" ("id", "name", "email", "role", "updatedAt") VALUES ('${ADMIN}', 'Admin', 'admin@example.com', 'ADMIN', now());
      INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${SHOP}', 'page-237', 'Page 237', 'Bastos', now());
      INSERT INTO "Book" ("id", "slug", "title", "author", "status", "updatedAt") VALUES
        ('${W_PENDING}', 'en-attente', 'En attente', 'Auteure A', 'PENDING_REVIEW', now()),
        ('${W_REFUSED_EMPTY}', 'refusee-vide', 'Refusée vide', 'Auteur B', 'REFUSED', now()),
        ('${W_APPROVED}', 'approuvee', 'Approuvée', 'Auteur C', 'APPROVED', now()),
        ('${W_REFUSED_DRAFT}', 'refusee-brouillon', 'Refusée brouillon', 'Auteur D', 'REFUSED', now()),
        ('${W_REFUSED_WITHDRAWN}', 'refusee-retiree', 'Refusée retirée', 'Auteur E', 'REFUSED', now()),
        ('${W_HOLDER}', 'detentrice', 'Détentrice', 'Auteur F', 'APPROVED', now()),
        ('${W_PENDING_TWO}', 'en-attente-deux', 'En attente deux', 'Auteur G', 'PENDING_REVIEW', now()),
        ('${W_ONLY_REFUSED}', 'seule-refusee', 'Seule refusée', 'Auteur H', 'APPROVED', now());
      INSERT INTO "BookEdition" ("id", "bookId", "isbn", "publisher", "status", "proposedByStoreId", "submittedAt",
                                 "reviewedAt", "reviewedById", "reviewNote", "refusedIsbn", "updatedAt") VALUES
        ('${E_PENDING}', '${W_PENDING}', '${ISBN_PENDING}', 'Clé', 'PENDING_REVIEW', '${SHOP}', now(), NULL, NULL, NULL, NULL, now()),
        ('${E_REFUSED_EMPTY}', '${W_REFUSED_EMPTY}', NULL, NULL, 'REFUSED', '${SHOP}', now(), now(), '${ADMIN}', 'Doublon.', '${ISBN_REFUSED_EMPTY}', now()),
        ('${E_APPROVED}', '${W_APPROVED}', NULL, 'Présence africaine', 'APPROVED', NULL, NULL, NULL, NULL, NULL, NULL, now()),
        ('${E_REFUSED_SIBLING}', '${W_APPROVED}', NULL, NULL, 'REFUSED', '${SHOP}', now(), now(), '${ADMIN}', NULL, NULL, now()),
        ('${E_REFUSED_DRAFT}', '${W_REFUSED_DRAFT}', NULL, NULL, 'REFUSED', '${SHOP}', now(), now(), '${ADMIN}', 'Titre mal saisi.', '${ISBN_REFUSED_DRAFT}', now()),
        ('${E_REFUSED_WITHDRAWN}', '${W_REFUSED_WITHDRAWN}', NULL, NULL, 'REFUSED', '${SHOP}', now(), now(), '${ADMIN}', NULL, '${ISBN_REFUSED_WITHDRAWN}', now()),
        ('${E_HOLDER}', '${W_HOLDER}', '${ISBN_HOLDER}', NULL, 'APPROVED', NULL, NULL, NULL, NULL, NULL, NULL, now()),
        ('${E_PENDING_TWO_A}', '${W_PENDING_TWO}', NULL, NULL, 'PENDING_REVIEW', '${SHOP}', now(), NULL, NULL, NULL, NULL, now()),
        ('${E_PENDING_TWO_B}', '${W_PENDING_TWO}', NULL, NULL, 'REFUSED', '${SHOP}', now(), now(), '${ADMIN}', NULL, NULL, now()),
        ('${E_ONLY_REFUSED}', '${W_ONLY_REFUSED}', NULL, NULL, 'REFUSED', '${SHOP}', now(), now(), '${ADMIN}', NULL, NULL, now());
      INSERT INTO "Listing" ("id", "bookId", "editionId", "storeId", "priceXaf", "condition", "quantity", "status", "publishedAt", "updatedAt") VALUES
        ('${L_PENDING_PUBLISHED}', '${W_PENDING}', '${E_PENDING}', '${SHOP}', 5000, 'GOOD', 2, 'PUBLISHED', now(), now()),
        ('${L_PENDING_DRAFT}', '${W_PENDING}', '${E_PENDING}', '${SHOP}', 5000, 'GOOD', 1, 'DRAFT', NULL, now()),
        ('${L_PENDING_WITHDRAWN}', '${W_PENDING}', '${E_PENDING}', '${SHOP}', 5000, 'GOOD', 1, 'WITHDRAWN', now(), now()),
        ('${L_REFUSED_DRAFT}', '${W_REFUSED_DRAFT}', '${E_REFUSED_DRAFT}', '${SHOP}', 4000, 'GOOD', 1, 'DRAFT', NULL, now()),
        ('${L_REFUSED_WITHDRAWN}', '${W_REFUSED_WITHDRAWN}', '${E_REFUSED_WITHDRAWN}', '${SHOP}', 4000, 'GOOD', 1, 'WITHDRAWN', now(), now());
      INSERT INTO "AuditEntry" ("id", "actorId", "action", "subjectType", "subjectId", "reason") VALUES
        (gen_random_uuid(), '${ADMIN}', 'REFERENCE_REFUSED', 'BookEdition', '${E_REFUSED_EMPTY}', 'Doublon.'),
        (gen_random_uuid(), '${ADMIN}', 'REFERENCE_REFUSED', 'BookEdition', '${E_REFUSED_DRAFT}', 'Titre mal saisi.');
    `);
    await db.query(migrationSql(MIGRATION));
    // The readers' fragments run below are today's (catalog/in-stock-copies.ts): they read today's
    // columns (story 05-02's `Listing.reservedQuantity`), so the migrations after this one apply too.
    for (const name of after) await db.query(migrationSql(name));
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  /** Runs one of the catalogue's own fragments (catalog/in-stock-copies.ts) on the scratch database. */
  const run = async (sql: Prisma.Sql) => (await db.query(sql.text, sql.values as unknown[])).rows;

  it("a pending edition's published copy is public", async () => {
    // The pending work and edition are ordinary references: nothing marks them any more.
    expect(await columns('Book')).not.toContain('status');
    expect(await columns('BookEdition')).not.toContain('status');
    // Its copies keep their own status: the published one is public (published, in stock, approved shop),
    // the draft and the withdrawn one stay hidden.
    const copies = await db.query(`SELECT "id", "status"::text FROM "Listing" WHERE "editionId" = $1 ORDER BY "id"`, [E_PENDING]);
    expect(copies.rows).toEqual([
      { id: L_PENDING_PUBLISHED, status: 'PUBLISHED' },
      { id: L_PENDING_DRAFT, status: 'DRAFT' },
      { id: L_PENDING_WITHDRAWN, status: 'WITHDRAWN' },
    ]);
    // The readers' own queries (catalog/in-stock-copies.ts): only the published copy in stock is
    // public, on the book page, in the search and on the home; the draft and the withdrawn one are not.
    expect((await run(bookOffers(W_PENDING))).map((row) => row.listingId)).toEqual([L_PENDING_PUBLISHED]);
    const searched = await run(Prisma.sql`WITH books AS (SELECT "id" FROM "Book" WHERE "id" = ${W_PENDING}::uuid) ${inStockCopies(cte('books'), Prisma.sql`f."id" AS "work"`)}`);
    expect(searched.map((row) => row.listingId)).toEqual([L_PENDING_PUBLISHED]);
    const home = await run(Prisma.sql`WITH copies AS (${inStockCopyDetails()}) SELECT "listingId" FROM copies WHERE "bookId" = ${W_PENDING}::uuid`);
    expect(home.map((row) => row.listingId)).toEqual([L_PENDING_PUBLISHED]);
    // The search finds it by its edition's ISBN and publisher (the search text counts every edition).
    const found = await db.query(`SELECT "id" FROM "Book" WHERE "searchText" LIKE $1`, [`%${ISBN_PENDING}%`]);
    expect(found.rows).toEqual([{ id: W_PENDING }]);
    // A pending work with a refused edition without copy: the work stays, the refused edition goes.
    expect(await ids('Book')).toContain(W_PENDING_TWO);
    expect(await ids('BookEdition')).toContain(E_PENDING_TWO_A);
    expect(await ids('BookEdition')).not.toContain(E_PENDING_TWO_B);
  });

  it('a refused edition without copy is deleted with its empty work', async () => {
    const editions = await ids('BookEdition');
    const works = await ids('Book');
    expect(editions).not.toContain(E_REFUSED_EMPTY);
    expect(works).not.toContain(W_REFUSED_EMPTY);
    // An approved work keeps its other edition; one whose only edition was deleted goes.
    expect(editions).not.toContain(E_REFUSED_SIBLING);
    expect(editions).toContain(E_APPROVED);
    expect(works).toContain(W_APPROVED);
    expect(editions).not.toContain(E_ONLY_REFUSED);
    expect(works).not.toContain(W_ONLY_REFUSED);
    // The journal keeps the past decisions.
    expect((await db.query(`SELECT count(*)::int AS n FROM "AuditEntry" WHERE "action" = 'REFERENCE_REFUSED'`)).rows[0].n).toBe(2);
  });

  it('a refused edition with a draft keeps it, with no ISBN: its refused ISBN is not given back', async () => {
    const edition = await db.query(`SELECT "bookId", "isbn", "proposedByStoreId" FROM "BookEdition" WHERE "id" = $1`, [E_REFUSED_DRAFT]);
    expect(edition.rows).toEqual([{ bookId: W_REFUSED_DRAFT, isbn: null, proposedByStoreId: SHOP }]);
    // No edition holds the refused ISBN: a refusal often meant a wrong one, and no desk could free it now.
    expect((await db.query(`SELECT 1 FROM "BookEdition" WHERE "isbn" IN ($1, $2)`, [ISBN_REFUSED_DRAFT, ISBN_REFUSED_WITHDRAWN])).rowCount).toBe(0);
    const copy = await db.query(`SELECT "status"::text, "publishedAt" FROM "Listing" WHERE "id" = $1`, [L_REFUSED_DRAFT]);
    expect(copy.rows).toEqual([{ status: 'DRAFT', publishedAt: null }]);
    // Its shop can publish it: nothing in the database stands in the way.
    await db.query(`UPDATE "Listing" SET "status" = 'PUBLISHED', "publishedAt" = now() WHERE "id" = $1`, [L_REFUSED_DRAFT]);
    await db.query(`UPDATE "Listing" SET "status" = 'DRAFT', "publishedAt" = NULL WHERE "id" = $1`, [L_REFUSED_DRAFT]);
  });

  it('a refused edition with a withdrawn copy stays, with no ISBN; the other ISBNs are untouched', async () => {
    const editions = await db.query(`SELECT "id", "isbn" FROM "BookEdition" WHERE "id" IN ($1, $2, $3) ORDER BY "id"`, [E_PENDING, E_REFUSED_WITHDRAWN, E_HOLDER]);
    expect(editions.rows).toEqual([
      { id: E_PENDING, isbn: ISBN_PENDING },
      { id: E_REFUSED_WITHDRAWN, isbn: null },
      { id: E_HOLDER, isbn: ISBN_HOLDER },
    ]);
    expect((await db.query(`SELECT "status"::text FROM "Listing" WHERE "id" = $1`, [L_REFUSED_WITHDRAWN])).rows).toEqual([{ status: 'WITHDRAWN' }]);
    expect(await ids('Book')).toContain(W_REFUSED_WITHDRAWN);
    expect(await run(bookOffers(W_REFUSED_WITHDRAWN))).toEqual([]);
  });

  it('drops every moderation column, index, CHECK and the enum, and keeps the provenance', async () => {
    expect(await columns('BookEdition')).toEqual(
      // titleLinks*: added by a later migration (story 15-05), applied in `beforeAll`; factsSource*: story 15-07's.
      ['bookId', 'createdAt', 'factsSource', 'factsSourceId', 'format', 'id', 'isbn', 'pages', 'proposedByStoreId', 'publishedYear', 'publisher', 'titleLinksAttempts', 'titleLinksCheckedAt', 'titleLinksStatus', 'updatedAt'].sort(),
    );
    const indexes = await db.query(`SELECT indexname FROM pg_indexes WHERE tablename IN ('Book', 'BookEdition') ORDER BY indexname`);
    expect(indexes.rows.map((row) => row.indexname)).toEqual(
      [
        'Book_pkey',
        'Book_searchText_idx',
        'Book_slug_key',
        // Story 15-11: the printings of one work.
        'Book_workId_idx',
        'Book_workKey_idx',
        'Book_work_several_idx',
        // Story 15-12: the printings of one author, for the pairs.
        'Book_workAuthor_idx',
        'BookEdition_bookId_idx',
        'BookEdition_id_bookId_key',
        'BookEdition_isbn_key',
        // Story 15-09: the ISBN prefix index (text_pattern_ops).
        'BookEdition_isbn_prefix_idx',
        'BookEdition_pkey',
        'BookEdition_proposedByStoreId_idx',
        'BookEdition_titleLinks_due_idx',
      ].sort(),
    );
    const checks = await db.query(`SELECT conname FROM pg_constraint WHERE conrelid = '"BookEdition"'::regclass AND conname ~ '(review|refused|duplicate|pending)'`);
    expect(checks.rows).toEqual([]);
    expect((await db.query(`SELECT 1 FROM pg_type WHERE typname = 'ReferenceStatus'`)).rowCount).toBe(0);
    // The search trigger no longer watches a status.
    const trigger = await db.query(`SELECT pg_get_triggerdef(oid) AS def FROM pg_trigger WHERE tgname = 'BookEdition_search_text'`);
    expect(trigger.rows[0].def).not.toMatch(/status/);
  });

  it('the rollback re-adds every column with every row APPROVED, and the migration applies again', async () => {
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES
        (gen_random_uuid()::text, 'stub', now(), $1, 1), (gen_random_uuid()::text, 'stub', now(), $2, 1)`,
      [MIGRATION, before[before.length - 1]],
    );
    // The later migrations were applied in `beforeAll` (the readers' fragments read their columns):
    // a real rollback reverts the newest first, so their rollbacks run before this one's, newest
    // first, as an operator would. This one's rollback then runs on the schema it was written for.
    await db.query('BEGIN');
    for (const name of [...after].reverse()) await db.query(readFileSync(`${PRISMA_DIR}rollbacks/${name}.down.sql`, 'utf8'));
    await db.query(readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8'));
    await db.query('COMMIT');
    expect(await columns('Listing')).not.toContain('reservedQuantity');
    expect((await db.query(`SELECT to_regclass('"StockMovement"') AS t`)).rows[0].t).toBeNull();
    expect((await db.query(`SELECT "migration_name" FROM "_prisma_migrations"`)).rows).toEqual([{ migration_name: before[before.length - 1] }]);
    expect((await db.query(`SELECT DISTINCT "status"::text FROM "Book"`)).rows).toEqual([{ status: 'APPROVED' }]);
    expect((await db.query(`SELECT DISTINCT "status"::text FROM "BookEdition"`)).rows).toEqual([{ status: 'APPROVED' }]);
    for (const column of ['submittedAt', 'reviewedAt', 'reviewedById', 'reviewNote', 'refusedIsbn', 'duplicateOfEditionId', 'duplicateScore']) {
      expect(await columns('BookEdition')).toContain(column);
    }
    const indexes = await db.query(`SELECT indexname FROM pg_indexes WHERE indexname IN ('Book_unapproved_idx', 'BookEdition_unapproved_idx', 'BookEdition_status_submittedAt_idx')`);
    expect(indexes.rowCount).toBe(3);
    // The CHECKs are back: a refused edition gives its ISBN back again.
    await expect(db.query(`UPDATE "BookEdition" SET "status" = 'REFUSED' WHERE "id" = $1`, [E_HOLDER])).rejects.toThrow(/BookEdition_refused_releases_isbn/);
    await expect(db.query(`UPDATE "BookEdition" SET "reviewNote" = '' WHERE "id" = $1`, [E_HOLDER])).rejects.toThrow(/BookEdition_reviewNote_length/);

    await db.query(migrationSql(MIGRATION));
    expect(await columns('Book')).not.toContain('status');
    expect(await ids('BookEdition')).toContain(E_REFUSED_DRAFT);
  });
});
