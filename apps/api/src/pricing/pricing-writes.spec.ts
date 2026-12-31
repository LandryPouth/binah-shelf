import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Story 08-12: `PricingSetting` is append-only and written by `pricing` only. dependency-cruiser
 * cannot see a Prisma model, so this reads the source of `src/` (as translation-writes.spec.ts
 * does): a row is created nowhere else than in `src/pricing`, and changed or deleted nowhere at all.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const OWNER = `pricing${sep}`;
const CLIENT_CREATE = /\.\s*pricingSetting\s*\.\s*(?:create|createMany|createManyAndReturn)\s*\(/;
const CLIENT_CHANGE = /\.\s*pricingSetting\s*\.\s*(?:update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)\s*\(/;
// The table quoted or not, with or without its schema.
const SQL_CREATE = /INSERT\s+INTO\s+(?:"?\w+"?\s*\.\s*)?"?PricingSetting\b/i;
const SQL_CHANGE = /(?:UPDATE|DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?)\s+(?:"?\w+"?\s*\.\s*)?"?PricingSetting\b/i;

const creates = (text: string) => CLIENT_CREATE.test(text) || SQL_CREATE.test(text);
const changes = (text: string) => CLIENT_CHANGE.test(text) || SQL_CHANGE.test(text);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

const matching = (test: (text: string) => boolean) =>
  sources(SRC)
    .filter((path) => test(readFileSync(path, 'utf8')))
    .map((path) => relative(SRC, path));

describe('PricingSetting is append-only and written by pricing only (story 08-12)', () => {
  it('no file updates or deletes a row, pricing included', () => {
    expect(matching(changes)).toEqual([]);
  });

  it('no file outside src/pricing creates a row; pricing does (the scan is not blind)', () => {
    expect(matching(creates)).toEqual([`${OWNER}pricing-settings.service.ts`]);
  });

  it.each([
    'await tx.pricingSetting.update({ where })',
    'prisma . pricingSetting . deleteMany ()',
    'UPDATE "PricingSetting" SET "reason" = 1',
    'DELETE FROM public."PricingSetting"',
    'TRUNCATE TABLE PricingSetting',
  ])('sees the change in %s', (text) => {
    expect(changes(text)).toBe(true);
  });

  it.each(['await tx.pricingSetting.create({ data })', 'INSERT INTO "PricingSetting" ("id") VALUES (1)'])('sees the creation in %s', (text) => {
    expect(creates(text)).toBe(true);
  });

  it('lets a read pass', () => {
    const text = 'db.pricingSetting.findFirst({ orderBy: { position: "desc" } })';
    expect(creates(text) || changes(text)).toBe(false);
  });
});
