import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261231090000_order_item_language (story 15-15): an order's line may keep the language
 * of the copy bought. Orders already placed stay as they are, with no language; the code from before
 * the migration still places and reads orders; then its rollback and the migration again. On a
 * scratch database of its own, built by replaying every migration before it.
 */
const MIGRATION = '20261231090000_order_item_language';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) => readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
const rollbackSql = () => readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8');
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_item_language_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000001501';
const STORE = '00000000-0000-4000-8000-000000001502';
const ORDER = '00000000-0000-4000-8000-000000001503';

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

  /** A line written as the code before the migration writes it: it names no language. */
  const oldLine = (id: string, title: string) =>
    db.query(
      `INSERT INTO "OrderItem" ("id", "orderId", "quantity", "unitPriceXaf", "title", "author", "condition", "storeName", "storeDistrict")
       VALUES ('${id}', '${ORDER}', 1, 6000, '${title}', 'Cal Newport', 'GOOD', 'Kiosque', 'Ngoa-Ekellé')`,
    );
  const orders = async () => (await db.query(`SELECT * FROM "Order" ORDER BY "id"`)).rows;
  const lines = async () => (await db.query(`SELECT * FROM "OrderItem" ORDER BY "id"`)).rows;
  const column = async () =>
    (await db.query(`SELECT is_nullable, column_default FROM information_schema.columns WHERE table_name = 'OrderItem' AND column_name = 'language'`)).rows;

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${USER}', 'Aïcha', 'aicha@example.test', now())`);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'kiosque', 'Kiosque', 'Ngoa-Ekellé', now())`);
    await db.query(
      `INSERT INTO "Order" ("id", "ref", "buyerId", "storeId", "mode", "booksXaf", "totalXaf", "holdExpiresAt", "idempotencyKey")
       VALUES ('${ORDER}', 'BNH-3112-0001', '${USER}', '${STORE}', 'CUSTOMER_PICKUP', 6000, 6000, now() + interval '15 minutes', gen_random_uuid())`,
    );
    await oldLine('00000000-0000-4000-8000-000000001511', 'Deep Work');
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('orders unchanged with no language; old code still writes and reads; only two lower-case letters; down and up again (criterion 11)', async () => {
    const [ordersBefore, linesBefore] = [await orders(), await lines()];

    await db.query(migrationSql(MIGRATION));
    expect(await column()).toEqual([{ is_nullable: 'YES', column_default: null }]);
    expect(await orders()).toEqual(ordersBefore);
    expect(await lines()).toEqual(linesBefore.map((line) => ({ ...line, language: null })));

    // The code from before the migration places a line and reads it back.
    await oldLine('00000000-0000-4000-8000-000000001512', 'Munyal');
    expect((await lines()).map((line) => line.language)).toEqual([null, null]);

    const set = (language: string) => db.query(`UPDATE "OrderItem" SET "language" = $1`, [language]);
    for (const bad of ['EN', 'eng', 'e', '']) await expect(set(bad)).rejects.toMatchObject({ constraint: 'OrderItem_language_iso' });
    await set('en');

    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(`INSERT INTO "_prisma_migrations" ("id", "checksum", "migration_name") VALUES ('m', 'c', '${MIGRATION}')`);
    await db.query(`BEGIN; ${rollbackSql()}; COMMIT`);
    expect(await column()).toEqual([]);
    expect(await lines()).toHaveLength(2);
    expect((await db.query(`SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '${MIGRATION}'`)).rowCount).toBe(0);

    await db.query(migrationSql(MIGRATION));
    expect((await lines()).map((line) => line.language)).toEqual([null, null]);
    expect(await orders()).toEqual(ordersBefore);
  });
});
