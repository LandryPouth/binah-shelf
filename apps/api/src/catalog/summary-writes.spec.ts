import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Story 05-06: `BookStockSummary` and `BookOfferSummary` are written by the database only, by the
 * triggers of migration `20261207130000_book_stock_summary` on "Listing" and "Store" (and, since
 * story 15-11, the summaries per work, by the same refresh and by the triggers of "Book"), in the
 * transaction of every write that changes what they hold. No TypeScript writes them: a write from
 * a module would skip the per-book lock and drift from the recomputation the search relies on.
 * Reads the source of `src/` (as inventory-writes.spec.ts does); the e2e tests live outside it.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const CLIENT_WRITE = /\.(?:bookStockSummary|bookOfferSummary|workStockSummary|workOfferSummary)\s*\.\s*(?:create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)\s*\(/;
const SQL_WRITE = /(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?)\s+(?:\w+\.)?"(?:BookStockSummary|BookOfferSummary|WorkStockSummary|WorkOfferSummary)"/i;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

export const writesSummary = (text: string): boolean => CLIENT_WRITE.test(text) || SQL_WRITE.test(text);

describe('the stock summary is written by the database only (story 05-06)', () => {
  it('no source under src/ writes BookStockSummary, BookOfferSummary, or the summaries per work (story 15-11)', () => {
    const writers = sources(SRC)
      .filter((path) => writesSummary(readFileSync(path, 'utf8')))
      .map((path) => relative(SRC, path));
    expect(writers).toEqual([]);
  });

  it('sees a write through the client and in SQL, and lets reads through', () => {
    expect(writesSummary('await tx.bookStockSummary.upsert({ where, create, update })')).toBe(true);
    expect(writesSummary('tx.workStockSummary.deleteMany({ where: { workId } })')).toBe(true);
    expect(writesSummary('tx.$executeRaw`UPDATE "WorkOfferSummary" SET "city" = ${c}`')).toBe(true);
    expect(writesSummary('tx.bookOfferSummary.deleteMany({ where: { storeId } })')).toBe(true);
    expect(writesSummary('tx.$executeRaw`INSERT INTO "BookStockSummary" ("bookId") VALUES (${id})`')).toBe(true);
    expect(writesSummary('tx.$executeRaw`UPDATE public."BookOfferSummary" SET "city" = ${c}`')).toBe(true);
    expect(writesSummary('tx.$executeRaw`DELETE FROM "BookOfferSummary" WHERE true`')).toBe(true);
    expect(writesSummary('tx.$executeRaw`TRUNCATE "BookStockSummary"`')).toBe(true);
    expect(writesSummary('FROM "BookStockSummary" s JOIN "Book" b ON b."id" = s."bookId"')).toBe(false);
    expect(writesSummary('prisma.bookOfferSummary.findMany({ where: { bookId } })')).toBe(false);
  });
});
