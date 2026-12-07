import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261207100000_stock_holds (story 05-02): the held count on Listing and its CHECK,
 * StockReservation and its CHECKs, the hold lines of StockMovement; then its rollback, refused
 * while a hold is ACTIVE, and the migration applies again. On a scratch database of its own
 * (`<test db>_holds_migration_test`), built by replaying every migration before it.
 */
const MIGRATION = '20261207100000_stock_holds';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_holds_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const STORE = '00000000-0000-4000-8000-000000000101';
const BOOK = '00000000-0000-4000-8000-000000000201';
const EDITION = '00000000-0000-4000-8000-000000000301';
const LISTING = '00000000-0000-4000-8000-000000000401';
const HOLD = '00000000-0000-4000-8000-000000000501';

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
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`);
    await db.query(`INSERT INTO "Book" ("id", "slug", "title", "author", "updatedAt") VALUES ('${BOOK}', 'petit-pays', 'Petit Pays', 'Gaël Faye', now())`);
    await db.query(`INSERT INTO "BookEdition" ("id", "bookId", "updatedAt") VALUES ('${EDITION}', '${BOOK}', now())`);
    await db.query(
      `INSERT INTO "Listing" ("id", "bookId", "editionId", "storeId", "priceXaf", "condition", "quantity", "status", "publishedAt", "updatedAt")
       VALUES ('${LISTING}', '${BOOK}', '${EDITION}', '${STORE}', 5500, 'NEW', 2, 'PUBLISHED', now(), now())`,
    );
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  const hold = (status = 'ACTIVE', quantity = 1, ended = status === 'ACTIVE' ? 'NULL' : 'now()') =>
    db.query(
      `INSERT INTO "StockReservation" ("id", "listingId", "storeId", "quantity", "status", "holderRef", "idempotencyKey", "expiresAt", "endedAt")
       VALUES ('${HOLD}', '${LISTING}', '${STORE}', ${quantity}, '${status}', 'checkout-1', 'k1', now() + interval '15 minutes', ${ended})`,
    );
  const line = (type: string, delta: number, heldDelta: number, reservation: string | null = HOLD) =>
    db.query(
      `INSERT INTO "StockMovement" ("id", "listingId", "storeId", "type", "delta", "heldDelta", "quantityAfter", "reservationId")
       VALUES (gen_random_uuid(), '${LISTING}', '${STORE}', '${type}', ${delta}, ${heldDelta}, 2, ${reservation === null ? 'NULL' : `'${reservation}'`})`,
    );

  it('the held count stays within on hand, holds and their lines keep their shape; the rollback reverses it', async () => {
    await db.query(migrationSql(MIGRATION));
    expect((await db.query(`SELECT "quantity", "reservedQuantity" FROM "Listing"`)).rows).toEqual([{ quantity: 2, reservedQuantity: 0 }]);
    await expect(db.query(`UPDATE "Listing" SET "reservedQuantity" = 3`)).rejects.toThrow(/Listing_reserved_within_stock/);
    await expect(db.query(`UPDATE "Listing" SET "reservedQuantity" = -1`)).rejects.toThrow(/Listing_reserved_within_stock/);
    await db.query(`UPDATE "Listing" SET "reservedQuantity" = 1`);
    await expect(db.query(`UPDATE "Listing" SET "quantity" = 0`)).rejects.toThrow(/Listing_reserved_within_stock/);

    // A hold: 1–999 copies, ended exactly when not ACTIVE, references 1–100 characters.
    await expect(hold('ACTIVE', 0)).rejects.toThrow(/StockReservation_quantity/);
    await expect(hold('ACTIVE', 1, 'now()')).rejects.toThrow(/StockReservation_ended/);
    await expect(hold('EXPIRED', 1, 'NULL')).rejects.toThrow(/StockReservation_ended/);
    await expect(
      db.query(
        `INSERT INTO "StockReservation" ("id", "listingId", "storeId", "quantity", "holderRef", "idempotencyKey", "expiresAt") VALUES ('${HOLD}', '${LISTING}', '${STORE}', 1, '', 'k', now() + interval '1 minute')`,
      ),
    ).rejects.toThrow(/StockReservation_refs/);
    await hold();

    // Lines: a hold adds to the held count only, a release takes it back only, a sale both; others never.
    await expect(line('RESERVATION', -1, 1)).rejects.toThrow(/StockMovement_held_shape/);
    await expect(line('RESERVATION', 0, 1, null)).rejects.toThrow(/StockMovement_held_shape/);
    await expect(line('RESERVATION_RELEASE', 0, 1)).rejects.toThrow(/StockMovement_held_shape/);
    await expect(line('SALE', -1, 0)).rejects.toThrow(/StockMovement_held_shape/);
    await expect(line('OPENING_BALANCE', 2, 1, null)).rejects.toThrow(/StockMovement_held_shape/);
    await line('RESERVATION', 0, 1);

    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES
        (gen_random_uuid()::text, 'stub', now(), $1, 1), (gen_random_uuid()::text, 'stub', now(), $2, 1)`,
      [MIGRATION, before[before.length - 1]],
    );
    const rollback = readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8');
    // An ACTIVE hold stops the rollback, and nothing of it lands.
    await db.query('BEGIN');
    await expect(db.query(rollback)).rejects.toThrow(/Active stock holds exist/);
    await db.query('ROLLBACK');
    expect((await db.query(`SELECT count(*)::int AS n FROM "StockReservation"`)).rows[0].n).toBe(1);

    await db.query(`UPDATE "StockReservation" SET "status" = 'RELEASED', "endedAt" = now()`);
    await db.query(`UPDATE "Listing" SET "reservedQuantity" = 0`);
    await db.query('BEGIN');
    await db.query(rollback);
    await db.query('COMMIT');
    expect((await db.query(`SELECT "migration_name" FROM "_prisma_migrations"`)).rows).toEqual([{ migration_name: before[before.length - 1] }]);
    expect((await db.query(`SELECT to_regclass('"StockReservation"') AS t`)).rows[0].t).toBeNull();
    expect((await db.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE column_name IN ('reservedQuantity', 'heldDelta', 'reservationId')`)).rows[0].n).toBe(0);
    expect((await db.query(`SELECT count(*)::int AS n FROM "StockMovement"`)).rows[0].n).toBe(0);
    expect((await db.query(`SELECT "quantity" FROM "Listing"`)).rows).toEqual([{ quantity: 2 }]);

    // And the migration applies again.
    await db.query(migrationSql(MIGRATION));
    expect((await db.query(`SELECT "reservedQuantity" FROM "Listing"`)).rows).toEqual([{ reservedQuantity: 0 }]);
    // Every CHECK it adds NOT VALID is validated by the migration itself (review P3-4).
    const checks = await db.query(
      `SELECT conname, convalidated FROM pg_constraint WHERE contype = 'c' AND conrelid IN ('"Listing"'::regclass, '"StockReservation"'::regclass, '"StockMovement"'::regclass)
         AND (conname LIKE 'StockReservation\\_%' OR conname IN ('Listing_reserved_within_stock', 'StockMovement_held_shape')) ORDER BY conname`,
    );
    expect(checks.rows).toEqual(
      ['Listing_reserved_within_stock', 'StockMovement_held_shape', 'StockReservation_ended', 'StockReservation_expires_after_creation', 'StockReservation_quantity', 'StockReservation_refs'].map(
        (conname) => ({ conname, convalidated: true }),
      ),
    );

    // A hold with history lines is never deleted alone (NO ACTION, review P3-5); deleting its copy
    // still removes the hold and every line, each by its cascade from "Listing".
    await hold();
    await line('RESERVATION', 0, 1);
    await expect(db.query(`DELETE FROM "StockReservation" WHERE "id" = '${HOLD}'`)).rejects.toThrow(/StockMovement_reservationId_fkey/);
    await db.query(`DELETE FROM "Listing" WHERE "id" = '${LISTING}'`);
    expect((await db.query(`SELECT (SELECT count(*) FROM "StockReservation")::int AS holds, (SELECT count(*) FROM "StockMovement")::int AS lines`)).rows).toEqual([{ holds: 0, lines: 0 }]);
  });
});
