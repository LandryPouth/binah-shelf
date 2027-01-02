import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20270102020000_ratings (story 18-04): `Rating`, one row per order and side, and its
 * CHECKs; then its rollback, in one transaction: the table and its two types go, the order stays,
 * and the migration applies again. On a scratch database of its own
 * (`<test db>_ratings_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20270102020000_ratings';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_ratings_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const SHOP = '00000000-0000-4000-8000-000000001841';
const READER = '00000000-0000-4000-8000-000000001842';
const ORDER = '00000000-0000-4000-8000-000000001843';

type Row = { side: string; stars?: number | null; tags?: string[] | null; comment?: string | null; reply?: string | null; repliedAt?: Date | null; hiddenAt?: Date | null };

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

  /** One row of a side, replacing that side's previous one: each case starts from none. */
  async function insert(row: Row) {
    await db.query(`DELETE FROM "Rating" WHERE "side" = $1::"RatingSide"`, [row.side]);
    return db.query(
      `INSERT INTO "Rating" ("id", "orderId", "side", "readerId", "storeId", "stars", "tags", "comment", "publishAt", "reply", "repliedAt", "hiddenAt")
       VALUES (gen_random_uuid(), $1, $2::"RatingSide", $3, $4, $5, $6::"RatingTag"[], $7, now(), $8, $9, $10)`,
      [ORDER, row.side, READER, SHOP, row.stars ?? null, row.tags === undefined ? [] : row.tags, row.comment ?? null, row.reply ?? null, row.repliedAt ?? null, row.hiddenAt ?? null],
    );
  }
  const reader = (over: Partial<Row> = {}): Row => ({ side: 'READER', stars: 4, ...over });
  const shop = (over: Partial<Row> = {}): Row => ({ side: 'SHOP', tags: ['ON_TIME'], ...over });
  const tableExists = async () => (await db.query(`SELECT to_regclass('"Rating"') AS t`)).rows[0].t !== null;

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "User" ("id", "email", "name", "updatedAt") VALUES ('${READER}', 'aicha@example.com', 'Aïcha', now())`);
    await db.query(
      `INSERT INTO "Store" ("id", "slug", "name", "district", "city", "status", "updatedAt") VALUES ('${SHOP}', 'feuillets', 'Feuillets', 'Bastos', 'YAOUNDE', 'APPROVED', now())`,
    );
    await db.query(
      `INSERT INTO "Order" ("id", "ref", "buyerId", "storeId", "status", "mode", "booksXaf", "deliveryFeeXaf", "totalXaf", "commissionRateBps", "providerFeeBps", "buyerShareBps", "buyerFeeXaf", "shopFeeXaf", "holdExpiresAt", "idempotencyKey")
       VALUES ('${ORDER}', 'BNH-0201-0001', '${READER}', '${SHOP}', 'HANDED_OVER', 'CUSTOMER_PICKUP', 4500, 0, 4500, 1000, 0, 0, 0, 450, now(), gen_random_uuid())`,
    );
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('holds each side to its own fields; the rollback drops it all, keeps the order, and the migration applies again', async () => {
    await db.query(migrationSql(MIGRATION));

    await insert(reader({ tags: ['WELL_PACKED', 'ON_TIME', 'AS_DESCRIBED'], comment: 'x'.repeat(500), reply: 'Merci.', repliedAt: new Date(), hiddenAt: new Date() }));
    await insert(shop({ tags: ['ON_TIME', 'COURTEOUS'] }));
    // One row per order and side.
    await expect(
      db.query(
        `INSERT INTO "Rating" ("id", "orderId", "side", "readerId", "storeId", "tags", "publishAt") VALUES (gen_random_uuid(), $1, 'SHOP', $2, $3, ARRAY['ON_TIME']::"RatingTag"[], now())`,
        [ORDER, READER, SHOP],
      ),
    ).rejects.toThrow(/Rating_orderId_side_key/);

    // Stars: the reader's, 1 to 5; none from the shop.
    await insert(reader({ stars: 1 }));
    await insert(reader({ stars: 5 }));
    for (const stars of [null, 0, 6]) await expect(insert(reader({ stars }))).rejects.toThrow(/Rating_stars/);
    await expect(insert(shop({ stars: 5 }))).rejects.toThrow(/Rating_stars/);

    // Tags: each side's own; the shop ticks at least one, the reader may tick none.
    await insert(reader({ tags: [] }));
    await expect(insert(reader({ tags: ['COURTEOUS'] }))).rejects.toThrow(/Rating_tags/);
    await expect(insert(shop({ tags: ['WELL_PACKED'] }))).rejects.toThrow(/Rating_tags/);
    await expect(insert(shop({ tags: ['ON_TIME', 'AS_DESCRIBED'] }))).rejects.toThrow(/Rating_tags/);
    await expect(insert(shop({ tags: [] }))).rejects.toThrow(/Rating_tags/);
    await expect(insert(shop({ tags: null }))).rejects.toThrow(/Rating_tags/);
    await expect(insert(reader({ tags: null }))).rejects.toThrow(/Rating_tags/);

    // A comment: the reader's only, 1 to 500 characters.
    await expect(insert(reader({ comment: '' }))).rejects.toThrow(/Rating_comment/);
    await expect(insert(reader({ comment: 'x'.repeat(501) }))).rejects.toThrow(/Rating_comment/);
    await expect(insert(shop({ comment: 'Bonjour' }))).rejects.toThrow(/Rating_comment/);

    // An answer comes whole, 1 to 500, and only to a comment; only a comment is hidden.
    await expect(insert(reader({ comment: 'Bien.', reply: 'Merci.' }))).rejects.toThrow(/Rating_reply_whole/);
    await expect(insert(reader({ comment: 'Bien.', repliedAt: new Date() }))).rejects.toThrow(/Rating_reply_whole/);
    await expect(insert(reader({ comment: 'Bien.', reply: '', repliedAt: new Date() }))).rejects.toThrow(/Rating_reply_whole/);
    await expect(insert(reader({ comment: 'Bien.', reply: 'x'.repeat(501), repliedAt: new Date() }))).rejects.toThrow(/Rating_reply_whole/);
    await expect(insert(reader({ reply: 'Merci.', repliedAt: new Date() }))).rejects.toThrow(/Rating_reply_whole/);
    await expect(insert(reader({ hiddenAt: new Date() }))).rejects.toThrow(/Rating_hidden/);

    await insert(reader({ comment: 'Bien.' }));
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES (gen_random_uuid()::text, 'stub', now(), $1, 1)`,
      [MIGRATION],
    );
    await db.query('BEGIN');
    await db.query(readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8'));
    await db.query('COMMIT');
    expect((await db.query(`SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = $1`, [MIGRATION])).rowCount).toBe(0);
    expect(await tableExists()).toBe(false);
    expect((await db.query(`SELECT 1 FROM pg_type WHERE typname IN ('RatingSide', 'RatingTag', '_RatingTag')`)).rowCount).toBe(0);
    expect((await db.query(`SELECT "ref" FROM "Order" WHERE "id" = $1`, [ORDER])).rows).toEqual([{ ref: 'BNH-0201-0001' }]);

    await db.query(migrationSql(MIGRATION));
    expect(await tableExists()).toBe(true);
    await insert(reader());
  });
});
