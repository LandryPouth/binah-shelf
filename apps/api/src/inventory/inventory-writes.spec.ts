import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Epic 05's boundary (approved on 05/12/2026): `Listing.quantity`, `Listing.reservedQuantity` and
 * `Listing.lowStockThreshold` are written by `inventory` only, and `inventory` writes nothing else
 * of `Listing`; `StockMovement` (and later `StockReservation`) only from `inventory`.
 * dependency-cruiser cannot see a Prisma model, so this reads the source of `src/` (as
 * listing-writes.spec.ts does): each write of `Listing` through the client (`x.listing.create(…)`,
 * `update`, `upsert`, `delete`, their `Many`) or in SQL (`INSERT INTO`, `UPDATE`, `DELETE FROM`
 * "Listing"), its arguments or
 * its statement up to the end of the template. The seed and the e2e tests live outside `src/`.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const OWNER = `inventory${sep}`;
const STOCK_COLUMNS = ['quantity', 'reservedQuantity', 'lowStockThreshold'] as const;
const CLIENT_WRITE = /\.listing\s*\.\s*(?:create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)\s*\(/g;
const SQL_WRITE = /(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+"Listing"/g;
const STOCK_TABLE_WRITE = /\.(?:stockMovement|stockReservation)\s*\.\s*(?:create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)\s*\(|(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+"(?:StockMovement|StockReservation)"/;
/**
 * A stock column named anywhere in a write: an object key (`quantity:`), a shorthand
 * (`{ priceXaf, quantity }`) or an SQL column (`"quantity"`). Strict on purpose: a write outside
 * `inventory` has no reason to name one.
 */
const NAMES_STOCK = new RegExp(`\\b(?:${STOCK_COLUMNS.join('|')})\\b`);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

/** The text of the call opened at `open` (the index of its `(`), up to its matching `)`. */
function callArguments(text: string, open: number): string {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return text.slice(open, i + 1);
  }
  return text.slice(open);
}

/** Every write of `Listing` in `text`: a client call's arguments, or an SQL statement up to the end of its template. */
export function listingWrites(text: string): string[] {
  const writes: string[] = [];
  for (const match of text.matchAll(CLIENT_WRITE)) writes.push(callArguments(text, match.index + match[0].length - 1));
  for (const match of text.matchAll(SQL_WRITE)) {
    const rest = text.slice(match.index);
    // SQL lives in templates (`Prisma.sql`, `$queryRaw`): the statement ends with its template.
    const end = rest.indexOf('`');
    writes.push(end > 0 ? rest.slice(0, end) : rest);
  }
  return writes;
}

/** The columns an `UPDATE "Listing" SET …` sets, quoted or not (`"quantity" = …`, `status = …`, `l."status" = …`). */
function setColumns(statement: string): string[] {
  const set = /\bSET\b([\s\S]*?)(?:\bWHERE\b|\bRETURNING\b|\bFROM\b|$)/i.exec(statement)?.[1] ?? '';
  return [...set.matchAll(/(?:^|,)\s*(?:\w+\.)?"?(\w+)"?\s*=/g)].map((m) => m[1]!);
}

type File = { path: string; text: string };

/** Files outside `inventory/` that write a stock column of `Listing`, or the stock tables. */
function stockWritersOutside(files: File[]): string[] {
  return files
    .filter(({ path }) => !path.startsWith(OWNER))
    .filter(({ text }) => STOCK_TABLE_WRITE.test(text) || listingWrites(text).some((write) => NAMES_STOCK.test(write)))
    .map(({ path }) => path);
}

/** Writes of `Listing` inside `inventory/` that touch more than its stock columns (or create, delete, upsert a copy). */
function inventoryOverreach(files: File[]): string[] {
  return files
    .filter(({ path }) => path.startsWith(OWNER))
    .flatMap(({ text }) => listingWrites(text))
    .filter((write) => {
      if (!/^UPDATE\s+"Listing"/.test(write)) return true;
      return setColumns(write).some((column) => !(STOCK_COLUMNS as readonly string[]).includes(column) && column !== 'updatedAt');
    });
}

describe('stock writes (epic 05 boundary)', () => {
  const files = sources(SRC).map((path) => ({ path: relative(SRC, path), text: readFileSync(path, 'utf8') }));

  it('Listing.quantity and the stock tables are written only in src/inventory/', () => {
    // The owner's own writes are seen, so the patterns still match the code they guard.
    expect(files.some(({ path, text }) => path.startsWith(OWNER) && listingWrites(text).some((write) => NAMES_STOCK.test(write)))).toBe(true);
    expect(files.some(({ path, text }) => path.startsWith(OWNER) && STOCK_TABLE_WRITE.test(text))).toBe(true);
    expect(stockWritersOutside(files)).toEqual([]);
  });

  it('src/inventory/ writes nothing of Listing but its stock columns', () => {
    expect(inventoryOverreach(files)).toEqual([]);
  });

  it('are seen through the client and in SQL', () => {
    const outside = (path: string, text: string) => stockWritersOutside([{ path, text }]);
    expect(outside(`listings${sep}x.ts`, 'await tx.listing.create({ data: { storeId, quantity: copy.quantity ?? 1 } })')).toEqual([`listings${sep}x.ts`]);
    expect(outside(`listings${sep}x.ts`, 'await tx.listing.update({\n  where: { id },\n  data: { priceXaf, quantity },\n})')).toEqual([`listings${sep}x.ts`]);
    expect(outside(`admin${sep}x.ts`, 'tx.listing.updateMany({ where, data: { reservedQuantity: 0 } })')).toEqual([`admin${sep}x.ts`]);
    expect(outside(`shops${sep}x.ts`, 'tx.$executeRaw`UPDATE "Listing" SET "lowStockThreshold" = 2 WHERE "id" = ${id}`')).toEqual([`shops${sep}x.ts`]);
    expect(outside(`catalog${sep}x.ts`, 'tx.$executeRaw`INSERT INTO "Listing" ("id", "quantity") VALUES (${id}, 3)`')).toEqual([`catalog${sep}x.ts`]);
    expect(outside(`listings${sep}x.ts`, 'await tx.stockMovement.create({ data })')).toEqual([`listings${sep}x.ts`]);
    expect(outside(`admin${sep}x.ts`, 'DELETE FROM "StockMovement" WHERE true')).toEqual([`admin${sep}x.ts`]);
    // Reads, and writes of other columns, are free.
    expect(outside(`catalog${sep}x.ts`, 'tx.listing.findMany({ where: { quantity: { gt: 0 } } })')).toEqual([]);
    expect(outside(`catalog${sep}x.ts`, 'WHERE l."quantity" > 0')).toEqual([]);
    expect(outside(`listings${sep}x.ts`, 'await tx.listing.update({ where: { id }, data: { priceXaf, status } })')).toEqual([]);
    expect(outside(`inventory${sep}x.ts`, 'tx.listing.update({ data: { quantity: 2 } })')).toEqual([]);

    const inside = (text: string) => inventoryOverreach([{ path: `inventory${sep}x.ts`, text }]);
    expect(inside('tx.$queryRaw`UPDATE "Listing" SET "quantity" = "quantity" + ${d}, "updatedAt" = ${now} WHERE "id" = ${id}`')).toEqual([]);
    expect(inside('tx.$queryRaw`UPDATE "Listing" SET "quantity" = 0, "status" = \'WITHDRAWN\' WHERE "id" = ${id}`')).toHaveLength(1);
    expect(inside('tx.listing.create({ data })')).toHaveLength(1);
    // Review P3-1: a delete, through the client or in SQL, and a column set without quotes.
    expect(inside('tx.listing.delete({ where: { id } })')).toHaveLength(1);
    expect(inside('tx.listing.deleteMany({ where: { storeId } })')).toHaveLength(1);
    expect(inside('tx.$executeRaw`DELETE FROM "Listing" WHERE "id" = ${id}`')).toHaveLength(1);
    expect(inside('tx.$queryRaw`UPDATE "Listing" SET "quantity" = 0, status = \'WITHDRAWN\' WHERE "id" = ${id}`')).toHaveLength(1);
    expect(inside('tx.$queryRaw`UPDATE "Listing" SET quantity = quantity - 1, updatedAt = now() WHERE "id" = ${id}`')).toEqual([]);
    expect(outside(`listings${sep}x.ts`, 'tx.$executeRaw`UPDATE "Listing" SET quantity = 0 WHERE "id" = ${id}`')).toEqual([`listings${sep}x.ts`]);
    expect(outside(`admin${sep}x.ts`, 'tx.listing.deleteMany({ where: { quantity: 0 } })')).toEqual([`admin${sep}x.ts`]);
  });
});
