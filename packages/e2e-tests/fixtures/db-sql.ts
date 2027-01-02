/**
 * The few rows the journeys need that no route writes (story 14-07): a role, a verified email, a
 * shop's owner, pickup hours, stock for repeated runs, a pending application. Run on `binah_e2e`,
 * or on the allow-listed preview in remote mode (`withE2eDb` checks it first). Every statement is
 * idempotent: the database is reused from run to run, never dropped.
 */
import pg from "pg";
import { databaseRefusal } from "./remote-mode";

/** A SQL string literal. */
export function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * Brings one copy (book slug × shop slug) to at least `free` copies beyond its holds, writing the
 * stock movement with it, as the seed does: the copy's history still ends at its quantity.
 */
export function topUpStockSql({ book, shop, free }: { book: string; shop: string; free: number }): string {
  if (!Number.isInteger(free) || free <= 0) throw new Error("topUpStockSql: free must be a positive integer");
  return `
WITH copy AS (
  SELECT l.id, l."storeId", l.quantity, l."reservedQuantity" + ${free} AS target
  FROM "Listing" l JOIN "Book" b ON b.id = l."bookId" JOIN "Store" s ON s.id = l."storeId"
  WHERE b.slug = ${sqlString(book)} AND s.slug = ${sqlString(shop)} AND l.quantity < l."reservedQuantity" + ${free}
), moved AS (
  INSERT INTO "StockMovement" (id, "listingId", "storeId", type, reason, delta, "quantityAfter")
  SELECT gen_random_uuid(), id, "storeId", 'MANUAL_ADJUSTMENT', 'COUNT_ERROR', target - quantity, target FROM copy
)
UPDATE "Listing" SET quantity = copy.target, "updatedAt" = now() FROM copy WHERE "Listing".id = copy.id;`;
}

/**
 * Puts one copy back to `quantity` on hand (never below what is held), writing the movement, as
 * `topUpStockSql` does.
 */
export function restoreStockSql({ listingId, quantity }: { listingId: string; quantity: number }): string {
  if (!Number.isInteger(quantity) || quantity < 0) throw new Error("restoreStockSql: quantity must be a natural number");
  return `
WITH copy AS (
  SELECT id, "storeId", quantity, GREATEST(${quantity}, "reservedQuantity") AS target
  FROM "Listing" WHERE id = ${sqlString(listingId)} AND quantity <> GREATEST(${quantity}, "reservedQuantity")
), moved AS (
  INSERT INTO "StockMovement" (id, "listingId", "storeId", type, reason, delta, "quantityAfter")
  SELECT gen_random_uuid(), id, "storeId", 'MANUAL_ADJUSTMENT', 'COUNT_ERROR', target - quantity, target FROM copy
)
UPDATE "Listing" SET quantity = copy.target, "updatedAt" = now() FROM copy WHERE "Listing".id = copy.id;`;
}

/** A new account (no password: it never signs in) with a PENDING shop application, for the admin's queue. */
export function pendingShopSql({ ownerEmail, slug, name }: { ownerEmail: string; slug: string; name: string }): string {
  return `
WITH owner AS (
  INSERT INTO "User" (id, name, email, "emailVerifiedAt", "updatedAt")
  VALUES (gen_random_uuid(), 'Candidat E2E', ${sqlString(ownerEmail.toLowerCase())}, now(), now())
  RETURNING id
)
INSERT INTO "Store" (id, slug, name, district, city, "ownerId", status, "submittedAt", address, "updatedAt")
SELECT gen_random_uuid(), ${sqlString(slug)}, ${sqlString(name)}, 'Bastos', 'YAOUNDE', owner.id, 'PENDING', now(),
       'Rue 1.234, face à la pharmacie', now()
FROM owner;`;
}

/** Verified email and role for an account the suite registered. */
export function accountRoleSql(email: string, role: "READER" | "SELLER" | "ADMIN"): string {
  return `UPDATE "User" SET role = ${sqlString(role)}, "emailVerifiedAt" = COALESCE("emailVerifiedAt", now()), "updatedAt" = now()
WHERE email = ${sqlString(email.toLowerCase())};`;
}

/**
 * This run's seller owns the seed shop `shop` (taken from the last run's seller: one shop per
 * account), approved by this run's admin (CHECK Store_owned_approved_reviewed), with pickup open
 * all day every day, so the checkout always offers pickup half-days.
 */
export function ownedShopSql({ shop, sellerEmail, adminEmail }: { shop: string; sellerEmail: string; adminEmail: string }): string {
  return `
UPDATE "Store" s SET "ownerId" = seller.id, status = 'APPROVED', "reviewedAt" = now(),
  "reviewedById" = admin.id, address = COALESCE(s.address, 'Rue de Bastos, face à l’ambassade'), "updatedAt" = now()
FROM "User" seller, "User" admin
WHERE s.slug = ${sqlString(shop)} AND seller.email = ${sqlString(sellerEmail.toLowerCase())} AND admin.email = ${sqlString(adminEmail.toLowerCase())};
INSERT INTO "PickupHours" ("storeId", weekday, "opensAt", "closesAt")
SELECT s.id, d, 0, 1440 FROM "Store" s, generate_series(1, 7) d WHERE s.slug = ${sqlString(shop)}
ON CONFLICT ("storeId", weekday) DO UPDATE SET "opensAt" = 0, "closesAt" = 1440;
UPDATE "Store" SET "ordersPausedFrom" = NULL, "ordersPausedUntil" = NULL, "ordersPausedNote" = NULL WHERE slug = ${sqlString(shop)};`;
}

/** Runs `fn` with a client on `url`, after checking the suite may write to it. */
export async function withE2eDb<T>(url: string, fn: (db: pg.Client) => Promise<T>): Promise<T> {
  const refusal = databaseRefusal(url);
  if (refusal) throw new Error(refusal);
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    return await fn(db);
  } finally {
    await db.end();
  }
}
