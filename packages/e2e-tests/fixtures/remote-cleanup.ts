/**
 * What remote mode (story 13-07) does around the journeys on the hosted preview. Before: wake it,
 * check the API and the site read the database the suite writes to, and note the seed rows the
 * journeys borrow (the shop's owner, its pickup hours, its copy's stock). After: put them back, end
 * the run's unpaid holds, remove its shop application and leave its accounts unable to sign in.
 * Nothing else is touched; orders and journal lines stay, under `e2e.…@binah.local` accounts.
 * The noted rows are restored only to the database they were read from.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import type pg from "pg";
import { restoreStockSql, withE2eDb } from "./db-sql";
import { databaseIdentity, journeyDatabaseUrl, readsSameDatabase, remoteTarget } from "./remote-mode";
import { accounts, authState, BOOK, type AccountName } from "./test-data";

/** Beside the signed-in states (git-ignored): the seed's values and the database's endpoint and name, no secret. */
const SNAPSHOT = join(dirname(authState("reader")), "remote-snapshot.json");

const E2E_USERS = `SELECT id FROM "User" WHERE email LIKE 'e2e.%@binah.local'`;

interface Snapshot {
  /** `databaseIdentity`. */
  database: string;
  shop: Record<"id" | "ownerId" | "status" | "reviewedAt" | "reviewedById" | "address" | "ordersPausedFrom" | "ordersPausedUntil" | "ordersPausedNote", string | null>;
  hours: { weekday: number; opensAt: number; closesAt: number }[];
  copies: { id: string; quantity: number }[];
}

/** A probe never follows a redirect: the address named is the one that must answer. */
const probe = (url: string) => fetch(url, { redirect: "manual", signal: AbortSignal.timeout(60_000) });

/** The free plans sleep: the API takes up to a minute, then the database, to answer. */
async function wake(url: string): Promise<void> {
  const deadline = Date.now() + 180_000;
  for (;;) {
    const response = await probe(url).catch(() => null);
    if (response?.ok) return;
    if (response && response.status >= 300 && response.status < 400) throw new Error(`e2e: la préview redirige (${url}).`);
    if (Date.now() > deadline) throw new Error(`e2e: la préview ne répond pas (${url}).`);
    await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
}

/** Read-only: the seed copy as the API, and the API behind the site, name it. */
async function assertPreviewReads(databaseUrl: string): Promise<void> {
  const { web, api } = remoteTarget();
  await wake(`${api}/v1/health?deep=1`);
  await wake(`${web}/api/health`);
  const known = await withE2eDb(databaseUrl, async (db) => {
    const { rows } = await db.query<{ id: string }>(
      'SELECT l.id FROM "Listing" l JOIN "Book" b ON b.id = l."bookId" JOIN "Store" s ON s.id = l."storeId" WHERE b.slug = $1 AND s.slug = $2',
      [BOOK.slug, BOOK.shop],
    );
    return rows.map((row) => row.id);
  });
  for (const base of [`${api}/v1`, `${web}/api/v1`]) {
    const response = await probe(`${base}/books/${BOOK.slug}`);
    const book = response.ok ? ((await response.json()) as { offers: { listingId: string; store: { slug: string } }[] }) : null;
    const named = book?.offers.filter((offer) => offer.store.slug === BOOK.shop).map((offer) => offer.listingId) ?? [];
    if (!readsSameDatabase(named, known)) {
      throw new Error(`e2e: ${base} ne lit pas la base de DATABASE_URL (ou la préview n’a plus « ${BOOK.slug} » en vente). Rien n’a été écrit.`);
    }
  }
}

async function takeSnapshot(db: pg.Client, database: string): Promise<void> {
  const shop = await db.query<Snapshot["shop"] & { ownerEmail: string | null }>(
    `SELECT s.id, s."ownerId", s.status::text AS status, s."reviewedAt"::text AS "reviewedAt", s."reviewedById", s.address,
            s."ordersPausedFrom"::text AS "ordersPausedFrom", s."ordersPausedUntil"::text AS "ordersPausedUntil", s."ordersPausedNote",
            u.email AS "ownerEmail"
     FROM "Store" s LEFT JOIN "User" u ON u.id = s."ownerId" WHERE s.slug = $1`,
    [BOOK.shop],
  );
  if (!shop.rows[0]) throw new Error(`e2e: boutique ${BOOK.shop} absente de la préview.`);
  const { ownerEmail, ...row } = shop.rows[0];
  // Owned by an earlier run's account: the seed shop has no owner.
  if (ownerEmail?.startsWith("e2e.")) Object.assign(row, { ownerId: null, reviewedAt: null, reviewedById: null });
  const hours = await db.query<Snapshot["hours"][number]>('SELECT weekday, "opensAt", "closesAt" FROM "PickupHours" WHERE "storeId" = $1', [row.id]);
  const copies = await db.query<Snapshot["copies"][number]>(
    'SELECT l.id, l.quantity FROM "Listing" l JOIN "Book" b ON b.id = l."bookId" WHERE b.slug = $1 AND l."storeId" = $2',
    [BOOK.slug, row.id],
  );
  mkdirSync(dirname(SNAPSHOT), { recursive: true });
  writeFileSync(SNAPSHOT, JSON.stringify({ database, shop: row, hours: hours.rows, copies: copies.rows } satisfies Snapshot));
}

async function restoreSeed(db: pg.Client, { shop, hours, copies }: Snapshot): Promise<void> {
  await db.query(
    `UPDATE "Store" SET "ownerId" = $2, status = $3, "reviewedAt" = $4, "reviewedById" = $5, address = $6,
       "ordersPausedFrom" = $7, "ordersPausedUntil" = $8, "ordersPausedNote" = $9, "updatedAt" = now() WHERE id = $1`,
    [shop.id, shop.ownerId, shop.status, shop.reviewedAt, shop.reviewedById, shop.address, shop.ordersPausedFrom, shop.ordersPausedUntil, shop.ordersPausedNote],
  );
  await db.query('DELETE FROM "PickupHours" WHERE "storeId" = $1', [shop.id]);
  for (const day of hours) {
    await db.query('INSERT INTO "PickupHours" ("storeId", weekday, "opensAt", "closesAt") VALUES ($1, $2, $3, $4)', [shop.id, day.weekday, day.opensAt, day.closesAt]);
  }
  for (const copy of copies) await db.query(restoreStockSql({ listingId: copy.id, quantity: copy.quantity }));
}

/** One transaction; also what a run that stopped half-way is repaired with. */
export async function cleanupRemote(databaseUrl: string): Promise<void> {
  const snapshot = existsSync(SNAPSHOT) ? (JSON.parse(readFileSync(SNAPSHOT, "utf8")) as Snapshot) : null;
  if (snapshot && snapshot.database !== databaseIdentity(databaseUrl)) {
    throw new Error(
      "e2e: l’instantané de packages/e2e-tests/.auth/ vient d’une autre base : rien n’a été écrit. Lancer test:e2e:preview:cleanup avec la DATABASE_URL de ce run (base disparue : mettre remote-snapshot.json à la corbeille).",
    );
  }
  await withE2eDb(databaseUrl, async (db) => {
    await db.query("BEGIN");
    try {
      // Unpaid orders end now: the API's sweep (or the next read) releases their copies itself.
      await db.query(`UPDATE "StockReservation" r SET "expiresAt" = now() FROM "Order" o
        WHERE r."holderRef" = o.id::text AND r.status = 'ACTIVE' AND r."expiresAt" > now() AND o."buyerId" IN (${E2E_USERS})`);
      await db.query(`UPDATE "Order" SET "holdExpiresAt" = now() WHERE status = 'PENDING_PAYMENT' AND "holdExpiresAt" > now() AND "buyerId" IN (${E2E_USERS})`);
      if (snapshot) await restoreSeed(db, snapshot);
      await db.query(`DELETE FROM "Store" s USING "User" u
        WHERE s."ownerId" = u.id AND u.email LIKE 'e2e.applicant.%@binah.local' AND s.slug LIKE 'librairie-e2e-%'`);
      // The accounts, an admin among them, on a public site: no password, no session, no role, no second factor.
      for (const table of ["Session", "SecondFactor", "RecoveryCode"]) {
        await db.query(`DELETE FROM "${table}" WHERE "userId"::text IN (SELECT id::text FROM "User" WHERE email LIKE 'e2e.%@binah.local')`);
      }
      await db.query(`UPDATE "User" SET role = 'READER', "passwordHash" = NULL, "credentialsChangedAt" = now(), "updatedAt" = now() WHERE id IN (${E2E_USERS})`);
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
  });
  rmSync(SNAPSHOT, { force: true });
  for (const name of Object.keys(accounts) as AccountName[]) rmSync(authState(name), { force: true });
  process.stdout.write("e2e: préview remise en état (boutique et stock du seed, comptes du run inutilisables)\n");
}

/** Before the first write: the preview is awake and reads this database; an unfinished run is repaired. */
export async function prepareRemote(databaseUrl: string): Promise<void> {
  await assertPreviewReads(databaseUrl);
  if (existsSync(SNAPSHOT)) await cleanupRemote(databaseUrl);
  await withE2eDb(databaseUrl, (db) => takeSnapshot(db, databaseIdentity(databaseUrl)));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  cleanupRemote(journeyDatabaseUrl()).catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
}
