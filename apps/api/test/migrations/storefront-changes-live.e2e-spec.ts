import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from '../test-database-url.js';

/**
 * Migration 20261205140000_storefront_changes_live (story 04-11) on story 03-07's change
 * requests, then its rollback: on a scratch database of its own
 * (`<test db>_storefront_migration_test`, created and dropped here), built by replaying every
 * migration before it, so the shared test database and its seed are never touched.
 */
const MIGRATION = '20261205140000_storefront_changes_live';
const PRISMA_DIR = fileURLToPath(new URL('../../prisma/', import.meta.url));
const migrationSql = (name: string) => readFileSync(`${PRISMA_DIR}migrations/${name}/migration.sql`, 'utf8');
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
  const name = `${url.pathname.slice(1).replace(/_test$/, '')}_storefront_migration_test`;
  url.pathname = `/${name}`;
  const admin = new URL(url);
  admin.pathname = '/postgres';
  return { url: url.toString(), admin: admin.toString(), name };
}

const ADMIN = '00000000-0000-4000-8000-000000000030';
const OWNER_PENDING = '00000000-0000-4000-8000-000000000031';
const OWNER_DECIDED = '00000000-0000-4000-8000-000000000032';
/** A shop with a pending request holding every field (text, enum, enum array). */
const SHOP_PENDING = '00000000-0000-4000-8000-000000000001';
/** A shop with only refused and cancelled requests (and an approved one, already applied). */
const SHOP_DECIDED = '00000000-0000-4000-8000-000000000002';
const REQUEST_PENDING = '00000000-0000-4000-8000-000000000041';
/** A seed shop (no owner) whose pending request only clears « À propos » and the hours. */
const SHOP_CLEARED = '00000000-0000-4000-8000-000000000003';
const REQUEST_CLEARED = '00000000-0000-4000-8000-000000000042';
/** The journal's actor when no account acted (`SYSTEM_ACTOR_ID`). */
const SYSTEM_ACTOR = '00000000-0000-0000-0000-000000000000';

const EVERY_FIELD = {
  name: 'Page 237 neuve',
  tagline: 'Une phrase toute neuve.',
  about: '<b>Bienvenue</b> chez nous.\n\nVoir ici.',
  city: 'DOUALA',
  district: 'Akwa',
  address: 'Boulevard de la Liberté',
  hours: 'Lun – sam · 9 h – 19 h',
  specialities: ['JEUNESSE', 'SCOLAIRE'],
  activityType: 'MARKET_STAND',
};

const PROFILE = `"name", "tagline", "about", "city"::text, "district", "address", "hours", "specialities"::text[], "activityType"::text`;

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

  const shop = async (id: string) => (await db.query(`SELECT "slug", ${PROFILE} FROM "Store" WHERE "id" = $1`, [id])).rows[0];
  const tableExists = async (name: string) => (await db.query(`SELECT to_regclass($1) IS NOT NULL AS "found"`, [`"${name}"`])).rows[0].found as boolean;
  const typeExists = async (name: string) => (await db.query(`SELECT count(*)::int AS "n" FROM pg_type WHERE typname = $1`, [name])).rows[0].n === 1;

  beforeAll(async () => {
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
    await asAdmin(`CREATE DATABASE "${scratch.name}"`);
    db = new pg.Client({ connectionString: scratch.url });
    await db.connect();
    for (const name of before) await db.query(migrationSql(name));
    await db.query(`
      INSERT INTO "User" ("id", "name", "email", "role", "updatedAt") VALUES
        ('${ADMIN}', 'Admin', 'admin@example.com', 'ADMIN', now()),
        ('${OWNER_PENDING}', 'Brice', 'brice@example.com', 'SELLER', now()),
        ('${OWNER_DECIDED}', 'Rose', 'rose@example.com', 'SELLER', now());
      INSERT INTO "Store" ("id", "slug", "name", "district", "city", "ownerId", "status", "reviewedAt", "reviewedById",
                           "tagline", "address", "specialities", "activityType", "about", "hours", "updatedAt") VALUES
        ('${SHOP_PENDING}', 'page-237', 'Page 237', 'Bastos', 'YAOUNDE', '${OWNER_PENDING}', 'APPROVED', now(), '${ADMIN}',
         'Librairie de quartier.', 'Rue 1.839', '{LITTERATURE_AFRICAINE}', 'SHOP_WITH_PREMISES', NULL, NULL, now()),
        ('${SHOP_DECIDED}', 'mama-rose', 'Stand Mama Rose', 'Marché central', 'YAOUNDE', '${OWNER_DECIDED}', 'APPROVED', now(), '${ADMIN}',
         'Bouquiniste de marché.', 'Allée 4', '{SCOLAIRE}', 'MARKET_STAND', 'Depuis 1998.', '7 h – 18 h', now());
      INSERT INTO "Store" ("id", "slug", "name", "district", "city", "about", "hours", "updatedAt") VALUES
        ('${SHOP_CLEARED}', 'feuillets', 'Feuillets', 'Akwa', 'DOUALA', 'Une librairie du port.', '8 h – 18 h', now());
      INSERT INTO "StoreChangeRequest" ("id", "storeId", "proposed", "reason", "status", "createdAt", "reviewedAt", "reviewedById", "reviewNote") VALUES
        ('${REQUEST_PENDING}', '${SHOP_PENDING}', '${JSON.stringify(EVERY_FIELD).replace(/'/g, "''")}', 'Nous avons déménagé', 'PENDING', now(), NULL, NULL, NULL),
        (gen_random_uuid(), '${SHOP_DECIDED}', '{"name": "Rose et fils"}', 'Nouveau nom de famille', 'REFUSED', now(), now(), '${ADMIN}', 'Ressemble à une autre boutique.'),
        (gen_random_uuid(), '${SHOP_DECIDED}', '{"hours": "Tous les jours"}', 'Ouvert le dimanche', 'CANCELLED', now(), NULL, NULL, NULL),
        (gen_random_uuid(), '${SHOP_DECIDED}', '{"tagline": "Bouquiniste de marché."}', 'Une phrase plus claire', 'APPROVED', now(), now(), '${ADMIN}', NULL),
        ('${REQUEST_CLEARED}', '${SHOP_CLEARED}', '{"about": null, "hours": null}', 'Nous fermons la page', 'PENDING', now(), NULL, NULL, NULL);
      -- The pending shop has old texts, so the journal's « before » holds what the request replaced.
      UPDATE "Store" SET "about" = 'Ancien texte.', "hours" = '8 h – 17 h' WHERE "id" = '${SHOP_PENDING}';
    `);
  });

  afterAll(async () => {
    await db?.end();
    await asAdmin(`DROP DATABASE IF EXISTS "${scratch.name}"`);
  });

  it('a pending request is applied and journaled, others dropped; the table is gone; the rollback brings it back empty', async () => {
    const decidedBefore = await shop(SHOP_DECIDED);
    await db.query(migrationSql(MIGRATION));

    // The pending request holds every field: each written to its column, the slug unchanged.
    expect(await shop(SHOP_PENDING)).toEqual({ slug: 'page-237', ...EVERY_FIELD });
    // Only refused, cancelled and approved requests: the shop is untouched.
    expect(await shop(SHOP_DECIDED)).toEqual(decidedBefore);

    // One journal line per pending request: the owner as actor, before/after, the seller's reason.
    const lines = await db.query(
      `SELECT "actorId", "action", "subjectType", "subjectId", "reason", "before", "after" FROM "AuditEntry" ORDER BY "subjectId"`,
    );
    expect(lines.rows.filter((line) => line.subjectId !== SHOP_CLEARED)).toEqual([
      {
        actorId: OWNER_PENDING,
        action: 'SHOP_PROFILE_CHANGED',
        subjectType: 'Store',
        subjectId: SHOP_PENDING,
        reason: 'Nous avons déménagé',
        before: {
          name: 'Page 237',
          tagline: 'Librairie de quartier.',
          about: 'Ancien texte.',
          city: 'YAOUNDE',
          district: 'Bastos',
          address: 'Rue 1.839',
          hours: '8 h – 17 h',
          specialities: ['LITTERATURE_AFRICAINE'],
          activityType: 'SHOP_WITH_PREMISES',
        },
        after: { ...EVERY_FIELD, appliedBy: 'migration', requestId: REQUEST_PENDING },
      },
    ]);

    // Cleared texts: both columns NULL; the shop has no owner, so the journal names the system as actor.
    expect(await shop(SHOP_CLEARED)).toMatchObject({ slug: 'feuillets', name: 'Feuillets', about: null, hours: null });
    expect(lines.rows.filter((line) => line.subjectId === SHOP_CLEARED)).toEqual([
      {
        actorId: SYSTEM_ACTOR,
        action: 'SHOP_PROFILE_CHANGED',
        subjectType: 'Store',
        subjectId: SHOP_CLEARED,
        reason: 'Nous fermons la page',
        before: { about: 'Une librairie du port.', hours: '8 h – 18 h' },
        after: { about: null, hours: null, appliedBy: 'migration', requestId: REQUEST_CLEARED },
      },
    ]);

    expect(await tableExists('StoreChangeRequest')).toBe(false);
    expect(await typeExists('StoreChangeRequestStatus')).toBe(false);

    // Rollback: the table, the enum, its indexes and CHECKs back, empty; the migration's row forgotten.
    await db.query(PRISMA_MIGRATIONS_TABLE);
    await db.query(
      `INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "applied_steps_count") VALUES
        (gen_random_uuid()::text, 'stub', now(), $1, 1), (gen_random_uuid()::text, 'stub', now(), $2, 1)`,
      [MIGRATION, before[before.length - 1]],
    );
    await db.query(readFileSync(`${PRISMA_DIR}rollbacks/${MIGRATION}.down.sql`, 'utf8'));
    const recorded = await db.query(`SELECT "migration_name" FROM "_prisma_migrations" ORDER BY "migration_name"`);
    expect(recorded.rows).toEqual([{ migration_name: before[before.length - 1] }]);
    expect(await tableExists('StoreChangeRequest')).toBe(true);
    expect((await db.query(`SELECT count(*)::int AS "n" FROM "StoreChangeRequest"`)).rows[0].n).toBe(0);
    const indexes = await db.query(`SELECT indexname FROM pg_indexes WHERE tablename = 'StoreChangeRequest' ORDER BY indexname`);
    expect(indexes.rows.map((r) => r.indexname)).toEqual([
      'StoreChangeRequest_one_pending_key',
      'StoreChangeRequest_pkey',
      'StoreChangeRequest_status_createdAt_idx',
      'StoreChangeRequest_storeId_createdAt_idx',
    ]);
    // Lossy: the applied values stay.
    expect((await shop(SHOP_PENDING)).name).toBe(EVERY_FIELD.name);
    // The CHECKs hold again: a short reason, and a second pending request on one shop, are refused.
    await expect(
      db.query(`INSERT INTO "StoreChangeRequest" ("id", "storeId", "proposed", "reason") VALUES (gen_random_uuid(), $1, '{"name": "x"}', 'court')`, [SHOP_PENDING]),
    ).rejects.toThrow(/StoreChangeRequest_reason_length/);
    await db.query(`INSERT INTO "StoreChangeRequest" ("id", "storeId", "proposed", "reason") VALUES (gen_random_uuid(), $1, '{"name": "x"}', 'Une raison valable')`, [SHOP_PENDING]);
    await expect(
      db.query(`INSERT INTO "StoreChangeRequest" ("id", "storeId", "proposed", "reason") VALUES (gen_random_uuid(), $1, '{"name": "y"}', 'Une raison valable')`, [SHOP_PENDING]),
    ).rejects.toThrow(/StoreChangeRequest_one_pending_key/);

    // And the migration applies again on the rolled-back database (the new pending request applied too).
    await db.query(migrationSql(MIGRATION));
    expect((await shop(SHOP_PENDING)).name).toBe('x');
    expect(await tableExists('StoreChangeRequest')).toBe(false);
  });
});
