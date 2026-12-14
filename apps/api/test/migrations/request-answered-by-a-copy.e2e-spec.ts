import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migrations 20261215010000_request_answered_by_a_copy and 20261215010100_request_answer_by_copy_check (story 11-09, criterion 2): the budget goes,
 * with its CHECK, from requests that had one or not; an answer may name the copy that answers it
 * (a copy deleted leaves the answer); a draft may name its request. Then its rollback, in one
 * transaction, brings the column back empty and forgets the migration, which applies again. On a
 * scratch database of its own, built by replaying every migration before it.
 */
const MIGRATION = '20261215010000_request_answered_by_a_copy';
/** Its companion: an answer by a copy has a condition and no availability (11-05's CHECK relaxed). */
const CHECK_MIGRATION = '20261215010100_request_answer_by_copy_check';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) =>
  readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_request_copy_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000001191';
const STORE = '00000000-0000-4000-8000-000000001192';
const BOOK = '00000000-0000-4000-8000-000000001193';
const EDITION = '00000000-0000-4000-8000-000000001194';
const LISTING = '00000000-0000-4000-8000-000000001195';
const WITH_BUDGET = '00000000-0000-4000-8000-000000001196';
const WITHOUT = '00000000-0000-4000-8000-000000001197';
const OLD_ANSWER = '00000000-0000-4000-8000-000000001198';
const DRAFT = '00000000-0000-4000-8000-000000001199';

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

  const columnsOf = async (table: string, names: string[]) =>
    (
      await db.query(
        `SELECT column_name FROM information_schema.columns WHERE table_name = $1 AND column_name = ANY($2) ORDER BY column_name`,
        [table, names],
      )
    ).rows.map((row) => row.column_name);
  const constraint = async (name: string) =>
    (await db.query(`SELECT 1 FROM pg_constraint WHERE conname = $1`, [name]))
      .rowCount;

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${USER}', 'Aïcha', 'request-copy-migration@example.test', now())`,
    );
    await db.query(
      `INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`,
    );
    await db.query(
      `INSERT INTO "Book" ("id", "slug", "title", "author", "updatedAt") VALUES ('${BOOK}', 'ville-cruelle', 'Ville cruelle', 'Eza Boto', now())`,
    );
    await db.query(
      `INSERT INTO "BookEdition" ("id", "bookId", "updatedAt") VALUES ('${EDITION}', '${BOOK}', now())`,
    );
    await db.query(
      `INSERT INTO "Listing" ("id", "bookId", "editionId", "storeId", "priceXaf", "condition", "quantity", "status", "publishedAt", "updatedAt")
       VALUES ('${LISTING}', '${BOOK}', '${EDITION}', '${STORE}', 5500, 'GOOD', 1, 'PUBLISHED', now(), now())`,
    );
    // Before: one request with a budget, one without, and an answer of 11-05 (a price, no copy).
    await db.query(
      `INSERT INTO "BookRequest" ("id", "userId", "title", "city", "expiresAt", "budgetXaf") VALUES
       ('${WITH_BUDGET}', '${USER}', 'Ville cruelle', 'YAOUNDE', now() + interval '60 days', 5000),
       ('${WITHOUT}', '${USER}', 'Mission terminée', 'YAOUNDE', now() + interval '60 days', NULL)`,
    );
    await db.query(
      `INSERT INTO "RequestAnswer" ("id", "requestId", "storeId", "priceXaf", "condition", "availability") VALUES ('${OLD_ANSWER}', '${WITH_BUDGET}', '${STORE}', 3800, 'GOOD', 'IN_SHOP')`,
    );
    await db.query(
      `INSERT INTO "ListingDraft" ("id", "storeId", "createdBy", "updatedAt") VALUES ('${DRAFT}', '${STORE}', '${USER}', now())`,
    );

    for (const name of [MIGRATION, CHECK_MIGRATION]) {
      await db.query(migrationSql(name));
      await db.query(
        `INSERT INTO "_prisma_migrations" ("id", "checksum", "migration_name", "finished_at", "applied_steps_count") VALUES (gen_random_uuid(), 'x', '${name}', now(), 1)`,
      );
    }
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('drops the budget and its CHECK, keeps every request and the answer of before; an answer names a copy, without availability; a draft its request', async () => {
    expect(await columnsOf('BookRequest', ['budgetXaf'])).toEqual([]);
    expect(await constraint('BookRequest_budget_range')).toBe(0);
    expect(
      (await db.query(`SELECT "id" FROM "BookRequest" ORDER BY "id"`)).rows,
    ).toEqual([{ id: WITH_BUDGET }, { id: WITHOUT }]);
    // The answer of before is still readable: its price, no copy.
    expect(
      (
        await db.query(
          `SELECT "priceXaf", "copyId" FROM "RequestAnswer" WHERE "id" = $1`,
          [OLD_ANSWER],
        )
      ).rows,
    ).toEqual([{ priceXaf: 3800, copyId: null }]);

    // An answer by a copy: its condition, no availability; an availability never without a condition.
    await db.query(
      `UPDATE "RequestAnswer" SET "copyId" = $1, "availability" = NULL WHERE "id" = $2`,
      [LISTING, OLD_ANSWER],
    );
    await expect(
      db.query(
        `UPDATE "RequestAnswer" SET "condition" = NULL, "availability" = 'IN_SHOP' WHERE "id" = $1`,
        [OLD_ANSWER],
      ),
    ).rejects.toMatchObject({
      constraint: 'RequestAnswer_availability_needs_condition',
    });
    await db.query(
      `UPDATE "ListingDraft" SET "requestId" = $1 WHERE "id" = $2`,
      [WITHOUT, DRAFT],
    );
    // A copy that does not exist is refused; a copy deleted leaves the answer, without its copy.
    await expect(
      db.query(
        `UPDATE "RequestAnswer" SET "copyId" = gen_random_uuid() WHERE "id" = $1`,
        [OLD_ANSWER],
      ),
    ).rejects.toMatchObject({ constraint: 'RequestAnswer_copyId_fkey' });
    await db.query('BEGIN');
    try {
      await db.query(`DELETE FROM "Listing" WHERE "id" = $1`, [LISTING]);
      expect(
        (
          await db.query(
            `SELECT "copyId" FROM "RequestAnswer" WHERE "id" = $1`,
            [OLD_ANSWER],
          )
        ).rows,
      ).toEqual([{ copyId: null }]);
    } finally {
      await db.query('ROLLBACK');
    }
    expect(
      (
        await db.query(
          `SELECT 1 FROM pg_indexes WHERE indexname = 'RequestAnswer_copyId_idx'`,
        )
      ).rowCount,
    ).toBe(1);
  });

  it('the rollback, in one transaction, brings the budget back empty, drops the links and forgets the migration; the migration applies again', async () => {
    // The companion first, as its runbook says, then the migration.
    for (const name of [CHECK_MIGRATION, MIGRATION]) {
      await db.query('BEGIN');
      await db.query(
        readFileSync(`${PRISMA_DIR}rollbacks/${name}.down.sql`, 'utf8'),
      );
      await db.query('COMMIT');
    }
    expect(await columnsOf('BookRequest', ['budgetXaf'])).toEqual([
      'budgetXaf',
    ]);
    expect(await constraint('BookRequest_budget_range')).toBe(1);
    expect(
      (await db.query(`SELECT "budgetXaf" FROM "BookRequest" ORDER BY "id"`))
        .rows,
    ).toEqual([{ budgetXaf: null }, { budgetXaf: null }]);
    expect(await columnsOf('RequestAnswer', ['copyId'])).toEqual([]);
    expect(await columnsOf('ListingDraft', ['requestId'])).toEqual([]);
    // The answers and the drafts stay; the migration is forgotten.
    // The answer by a copy reads « En rayon » again, under 11-05's CHECK.
    expect(
      (
        await db.query(
          `SELECT "priceXaf", "condition"::text, "availability"::text FROM "RequestAnswer" WHERE "id" = $1`,
          [OLD_ANSWER],
        )
      ).rows,
    ).toEqual([{ priceXaf: 3800, condition: 'GOOD', availability: 'IN_SHOP' }]);
    expect(await constraint('RequestAnswer_offer_both')).toBe(1);
    expect(
      (await db.query(`SELECT 1 FROM "ListingDraft" WHERE "id" = $1`, [DRAFT]))
        .rowCount,
    ).toBe(1);
    expect(
      (
        await db.query(
          `SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = ANY($1)`,
          [[MIGRATION, CHECK_MIGRATION]],
        )
      ).rowCount,
    ).toBe(0);

    await db.query(migrationSql(MIGRATION));
    await db.query(migrationSql(CHECK_MIGRATION));
    expect(await columnsOf('BookRequest', ['budgetXaf'])).toEqual([]);
    expect(await columnsOf('RequestAnswer', ['copyId'])).toEqual(['copyId']);
  });
});
