import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Only `listings` writes `Listing` (story 04-02 Decisions, review 1), and `inventory` its stock
 * columns (epic 05, amended on 05/12/2026: inventory-writes.spec.ts holds it to those columns). `Listing.status` defaults
 * to PUBLISHED so the fixtures of epic 06 stay public: a writer elsewhere that forgets `status`
 * would publish at once. dependency-cruiser cannot see a Prisma model, so this reads the source:
 * a write through the client (`x.listing.create(…)`, `update`, `upsert`, `delete`, their `Many`)
 * or in SQL (`INSERT INTO`, `UPDATE`, `DELETE FROM` "Listing") outside `src/listings/` fails.
 * The seed and the e2e tests live outside `src/` and stay free.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const OWNER = `listings${sep}`;
/** Writes `Listing.quantity` (and later `reservedQuantity`, `lowStockThreshold`) only: inventory-writes.spec.ts. */
const STOCK_OWNER = `inventory${sep}`;
const WRITE = /\.listing\s*\.\s*(?:create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)\s*\(|(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+"Listing"/;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
    return /\.ts$/.test(entry.name) && !/\.spec\.ts$/.test(entry.name) ? [path] : [];
  });
}

function listingWritersOutside(files: Array<{ path: string; text: string }>): string[] {
  return files.filter(({ path, text }) => !path.startsWith(OWNER) && !path.startsWith(STOCK_OWNER) && WRITE.test(text)).map(({ path }) => path);
}

describe('Listing writes', () => {
  it('happen only in src/listings/', () => {
    const files = sources(SRC).map((path) => ({ path: relative(SRC, path), text: readFileSync(path, 'utf8') }));
    // The owner's own write is seen, so the pattern still matches the code it guards.
    expect(files.some(({ path, text }) => path.startsWith(OWNER) && WRITE.test(text))).toBe(true);
    expect(listingWritersOutside(files)).toEqual([]);
  });

  it('are seen through the client and in SQL', () => {
    const at = (path: string, text: string) => listingWritersOutside([{ path, text }]);
    expect(at(`shops${sep}x.ts`, 'await tx.listing.create({ data })')).toEqual([`shops${sep}x.ts`]);
    expect(at(`catalog${sep}x.ts`, 'this.prisma.listing\n  .updateMany({ where })')).toEqual([`catalog${sep}x.ts`]);
    expect(at(`shelf${sep}x.ts`, 'tx.$executeRaw`UPDATE "Listing" SET "quantity" = 0`')).toEqual([`shelf${sep}x.ts`]);
    expect(at(`admin${sep}x.ts`, 'INSERT INTO "Listing" ("id") VALUES ($1)')).toEqual([`admin${sep}x.ts`]);
    expect(at(`catalog${sep}x.ts`, 'tx.listing.findMany({ where })')).toEqual([]);
    expect(at(`catalog${sep}x.ts`, 'JOIN "Listing" l ON l."bookId" = b."id"')).toEqual([]);
    expect(at(`listings${sep}x.ts`, 'await tx.listing.create({ data })')).toEqual([]);
    expect(at(`inventory${sep}x.ts`, 'tx.$queryRaw`UPDATE "Listing" SET "quantity" = 0`')).toEqual([]);
  });
});
