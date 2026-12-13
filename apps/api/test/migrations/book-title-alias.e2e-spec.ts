import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261213100000_book_title_alias (story 15-03): a book's titles in other languages and
 * the claims of the shops that typed them, and every shop that ever vouched. Its CHECKs hold (ISO language, 1–200 characters, an
 * open source names its record, a removal names who, never linked to itself), one alias per book,
 * language and normalised title; the rollback drops the three tables (aliases, claims, vouchers) and both enums, leaves the app's tables
 * as they were, and the migration applies again. On a scratch database of its own.
 */
const MIGRATION = '20261213100000_book_title_alias';
const BOOK = 'b0000000-1503-4000-8000-000000000001';
const OTHER = 'b0000000-1503-4000-8000-000000000002';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_alias_migration_test`;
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

  const tables = async () =>
    (await db.query(`SELECT relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND relname <> '_prisma_migrations' ORDER BY 1`)).rows.map(
      (r: { relname: string }) => r.relname,
    );
  const types = async () => (await db.query(`SELECT typname FROM pg_type WHERE typname LIKE 'BookTitleAlias%' ORDER BY 1`)).rows.map((r: { typname: string }) => r.typname);
  let n = 0;
  const alias = (fields: { title?: string; language?: string; source?: string; sourceRef?: string | null; removedAt?: boolean; removedBy?: string | null; linked?: string | null; bookId?: string }) =>
    db.query(
      `INSERT INTO "BookTitleAlias" ("id", "bookId", "title", "language", "source", "sourceRef", "removedAt", "removedBy", "linkedBookId")
       VALUES (gen_random_uuid(), $1, $2, $3, $4::"BookTitleAliasSource", $5, CASE WHEN $6 THEN now() END, $7, $8)`,
      [fields.bookId ?? BOOK, fields.title ?? `Title ${++n}`, fields.language ?? 'en', fields.source ?? 'SELLER', fields.sourceRef ?? null, fields.removedAt ?? false, fields.removedBy ?? null, fields.linked ?? null],
    );
  /** The constraint a statement broke, or null when it passed. */
  const broken = (run: Promise<unknown>) => run.then(() => null, (error: { constraint?: string }) => error.constraint ?? 'error');

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    for (const [id, title] of [[BOOK, 'Une vie de boy'], [OTHER, 'Houseboy']])
      await db.query(`INSERT INTO "Book" ("id", "slug", "title", "author", "updatedAt") VALUES ($1, $2, $3, 'Ferdinand Oyono', now())`, [id, id, title]);
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('the CHECKs and the unique title hold, the normalised title is generated; the rollback drops it all and the migration applies again', async () => {
    const tablesBefore = await tables();
    await db.query(migrationSql(MIGRATION));

    expect(await broken(alias({ title: 'Houseboy', linked: OTHER }))).toBeNull();
    expect((await db.query(`SELECT "searchTitle", "kind" FROM "BookTitleAlias" WHERE "title" = 'Houseboy'`)).rows).toEqual([{ searchTitle: 'houseboy', kind: 'TRANSLATION' }]);
    expect(await broken(alias({ title: 'HOUSEBOY' }))).toBe('BookTitleAlias_bookId_language_searchTitle_key');
    expect(await broken(alias({ title: 'Houseboy', language: 'de' }))).toBeNull();
    expect(await broken(alias({ language: 'eng' }))).toBe('BookTitleAlias_language_iso');
    expect(await broken(alias({ title: '' }))).toBe('BookTitleAlias_title_length');
    expect(await broken(alias({ title: 'x'.repeat(201) }))).toBe('BookTitleAlias_title_length');
    expect(await broken(alias({ source: 'OPEN_LIBRARY' }))).toBe('BookTitleAlias_open_source_ref');
    expect(await broken(alias({ source: 'WIKIDATA', sourceRef: 'Q123' }))).toBeNull();
    expect(await broken(alias({ removedAt: true }))).toBe('BookTitleAlias_removed_by');
    expect(await broken(alias({ removedAt: true, removedBy: OTHER }))).toBeNull();
    expect(await broken(alias({ linked: BOOK }))).toBe('BookTitleAlias_not_self_linked');

    // A linked book deleted: the alias stays, unlinked.
    await db.query(`DELETE FROM "Book" WHERE "id" = $1`, [OTHER]);
    expect((await db.query(`SELECT "linkedBookId" FROM "BookTitleAlias" WHERE "title" = 'Houseboy' AND "language" = 'en'`)).rows).toEqual([{ linkedBookId: null }]);

    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES
        (gen_random_uuid()::text, 'stub', now(), $1, 1), (gen_random_uuid()::text, 'stub', now(), $2, 1)`,
      [MIGRATION, before[before.length - 1]],
    );
    await db.query('BEGIN');
    await db.query(readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8'));
    await db.query('COMMIT');
    expect(await tables()).toEqual(tablesBefore);
    expect(await types()).toEqual([]);
    expect((await db.query(`SELECT "migration_name" FROM "_prisma_migrations"`)).rows).toEqual([{ migration_name: before[before.length - 1] }]);

    await db.query(migrationSql(MIGRATION));
    expect((await tables()).filter((t: string) => !tablesBefore.includes(t))).toEqual(['BookTitleAlias', 'BookTitleAliasClaim', 'BookTitleAliasVoucher']);
  });
});
