import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261212210000_order_handover_facts (story 12-08): the handover's facts as data next to
 * the French labels of 07-04 — the delay, the city of a « Reste de … » zone, the pickup half-day —
 * backfilled from those labels, a label it cannot read left as the only truth. Then its rollback,
 * after which the labels are untouched and the migration applies (and backfills) again. On a scratch
 * database of its own (`<test db>_order_handover_facts_test`), built by replaying every migration before it.
 */
const MIGRATION = '20261212210000_order_handover_facts';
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_order_handover_facts_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const USER = '00000000-0000-4000-8000-000000000301';
const STORE = '00000000-0000-4000-8000-000000000302';
const BASE = `INSERT INTO "Order" ("id", "ref", "buyerId", "storeId", "mode", "booksXaf", "totalXaf", "holdExpiresAt", "idempotencyKey", "createdAt"`;
const PHONE = '+237690123456';

type Facts = { ref: string; delay: string | null; restOfCity: string | null; pickupDay: string | null; pickupFrom: number | null; pickupTo: number | null };

describe(`migration ${MIGRATION}`, () => {
  const scratch = scratchUrl();
  let db: pg.Client;
  let n = 0;

  async function asAdmin(sql: string): Promise<void> {
    const admin = new pg.Client({ connectionString: scratch.admin });
    await admin.connect();
    try {
      await admin.query(sql);
    } finally {
      await admin.end();
    }
  }

  const ref = () => `BNH-1212-${String(++n).padStart(4, '0')}`;
  const delivery = (createdAt: string, zoneLabel: string, delayLabel: string) =>
    db.query(
      `${BASE}, "termsAcceptedAt", "zoneLabel", "carrier", "delayLabel", "recipientName", "recipientPhone", "district", "addressLine")
       VALUES (gen_random_uuid(), $1, '${USER}', '${STORE}', 'SELLER_DELIVERY', 5000, 5000, now(), gen_random_uuid(), $2, now(), $3, 'SELLER', $4, 'Aïcha', '${PHONE}', 'Bastos', 'Rue 1')`,
      [ref(), createdAt, zoneLabel, delayLabel],
    );
  const pickup = (createdAt: string, pickupSlot: string) =>
    db.query(
      `${BASE}, "termsAcceptedAt", "recipientName", "recipientPhone", "pickupAddress", "pickupSlot")
       VALUES (gen_random_uuid(), $1, '${USER}', '${STORE}', 'CUSTOMER_PICKUP', 5000, 5000, now(), gen_random_uuid(), $2, now(), 'Aïcha', '${PHONE}', 'Rue 1.839, Bastos', $3)`,
      [ref(), createdAt, pickupSlot],
    );
  const facts = async (): Promise<Facts[]> =>
    (await db.query(`SELECT "ref", "delay", "restOfCity", "pickupDay", "pickupFrom", "pickupTo" FROM "Order" ORDER BY "ref"`)).rows;
  const labels = async () => (await db.query(`SELECT "ref", "zoneLabel", "delayLabel", "pickupSlot" FROM "Order" ORDER BY "ref"`)).rows;

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`INSERT INTO "User" ("id", "name", "email", "updatedAt") VALUES ('${USER}', 'Aïcha', 'aicha@example.test', now())`);
    await db.query(`INSERT INTO "Store" ("id", "slug", "name", "district", "updatedAt") VALUES ('${STORE}', 'page-237', 'Page 237', 'Bastos', now())`);
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('backfills what the labels of 07-04 say, leaves what they do not, holds the window, and rolls back without loss', async () => {
    const placed = '2026-12-11T09:00:00Z';
    await delivery(placed, 'Bastos, Nlongkak', 'Demain'); // 0001
    await delivery(placed, 'Reste de Yaoundé', 'Sous 48 h'); // 0002
    await delivery(placed, 'Reste de Limbé', '3 à 4 jours'); // 0003
    await delivery(placed, 'Akwa', 'Aujourd’hui'); // 0004
    await pickup(placed, 'Samedi 12 déc. · 9 h – 12 h'); // 0005
    await pickup(placed, 'Aujourd’hui 11 déc. · 14 h 15 – 19 h'); // 0006
    await pickup('2026-12-31T12:00:00Z', 'Lundi 4 janv. · 9 h – 12 h'); // 0007: next year
    await pickup('2026-12-31T23:30:00Z', 'Samedi 2 janv. · 8 h – 12 h'); // 0008: a January slot read across the new year (no reachable label tells Douala's time zone from UTC: a slot is at most 22 days ahead)
    // What it cannot read stays null: another wording, an impossible date, an empty half-day.
    await delivery(placed, 'Reste du monde', 'Bientôt'); // 0009
    await pickup(placed, 'Samedi · le matin'); // 0010
    await pickup(placed, 'Lundi 31 févr. · 9 h – 12 h'); // 0011
    await pickup(placed, 'Lundi 14 déc. · 12 h – 9 h'); // 0012
    // An order of 07-01: no snapshot at all.
    await db.query(`${BASE}) VALUES (gen_random_uuid(), $1, '${USER}', '${STORE}', 'CUSTOMER_PICKUP', 5000, 5000, now(), gen_random_uuid(), $2)`, [ref(), placed]);
    const labelsBefore = await labels();

    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(migrationSql(MIGRATION));

    const none = { delay: null, restOfCity: null, pickupDay: null, pickupFrom: null, pickupTo: null };
    expect(await facts()).toEqual([
      { ref: 'BNH-1212-0001', ...none, delay: 'NEXT_DAY' },
      { ref: 'BNH-1212-0002', ...none, delay: 'WITHIN_48H', restOfCity: 'YAOUNDE' },
      { ref: 'BNH-1212-0003', ...none, delay: 'THREE_TO_FOUR_DAYS', restOfCity: 'LIMBE' },
      { ref: 'BNH-1212-0004', ...none, delay: 'SAME_DAY' },
      { ref: 'BNH-1212-0005', ...none, pickupDay: '2026-12-12', pickupFrom: 540, pickupTo: 720 },
      { ref: 'BNH-1212-0006', ...none, pickupDay: '2026-12-11', pickupFrom: 855, pickupTo: 1140 },
      { ref: 'BNH-1212-0007', ...none, pickupDay: '2027-01-04', pickupFrom: 540, pickupTo: 720 },
      { ref: 'BNH-1212-0008', ...none, pickupDay: '2027-01-02', pickupFrom: 480, pickupTo: 720 },
      { ref: 'BNH-1212-0009', ...none },
      { ref: 'BNH-1212-0010', ...none },
      { ref: 'BNH-1212-0011', ...none },
      { ref: 'BNH-1212-0012', ...none },
      { ref: 'BNH-1212-0013', ...none },
    ]);
    // The labels are never touched: they stay the fallback and the API clients' field.
    expect(await labels()).toEqual(labelsBefore);

    // The half-day is all three or none, a real day shape, and a forward window within the day.
    for (const bad of [
      `"pickupDay" = '2026-12-12', "pickupFrom" = NULL, "pickupTo" = NULL`,
      `"pickupDay" = '12/12/2026', "pickupFrom" = 540, "pickupTo" = 720`,
      `"pickupDay" = '2026-12-12', "pickupFrom" = 720, "pickupTo" = 540`,
      `"pickupDay" = '2026-12-12', "pickupFrom" = 540, "pickupTo" = 1500`,
    ]) {
      await expect(db.query(`UPDATE "Order" SET ${bad} WHERE "ref" = 'BNH-1212-0010'`)).rejects.toThrow(/Order_pickup_window/);
    }

    // The rollback: the columns go, the labels stay, and the migration applies and backfills again.
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES (gen_random_uuid()::text, 'stub', now(), $1, 1)`,
      [MIGRATION],
    );
    const rollback = readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8');
    await db.query('BEGIN');
    await db.query(rollback);
    await db.query('COMMIT');
    expect((await db.query(`SELECT count(*)::int AS n FROM "_prisma_migrations" WHERE "migration_name" = $1`, [MIGRATION])).rows[0].n).toBe(0);
    expect((await db.query(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'Order' AND column_name IN ('delay', 'restOfCity', 'pickupDay', 'pickupFrom', 'pickupTo')`)).rows[0].n).toBe(0);
    expect(await labels()).toEqual(labelsBefore);
    await db.query(migrationSql(MIGRATION));
    expect((await facts()).find((row) => row.ref === 'BNH-1212-0007')).toMatchObject({ pickupDay: '2027-01-04' });
  });
});
