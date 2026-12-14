import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Story 10-05's boundary: `ListingReport` is written by `moderation` only. dependency-cruiser cannot
 * see a Prisma model, so this reads the source of `src/` (as idea-writes.spec.ts does): each write
 * through the client (`x.listingReport.create(…)`, `update`, `upsert`, `delete`, their `Many`) or in
 * SQL (`INSERT INTO`, `UPDATE`, `DELETE FROM` "ListingReport"). The seed and the e2e tests live outside `src/`.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const OWNER = `moderation${sep}`;
const WRITE =
  /\.listingReport\s*\.\s*(?:create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)\s*\(|(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+"ListingReport"/;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return entry.name === 'generated' ? [] : sources(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')
      ? [path]
      : [];
  });
}

describe('ListingReport writes (story 10-05): only moderation writes ListingReport', () => {
  it('the pattern sees a client write and an SQL one', () => {
    expect(WRITE.test('await tx.listingReport.updateMany({ where })')).toBe(
      true,
    );
    expect(WRITE.test('INSERT INTO "ListingReport" ("id") VALUES ($1)')).toBe(
      true,
    );
    expect(WRITE.test('UPDATE "ListingReport" SET "closedAt" = now()')).toBe(
      true,
    );
    expect(WRITE.test('await tx.listingReport.findMany({})')).toBe(false);
  });

  it('no file outside moderation/ writes ListingReport', () => {
    const offenders = sources(SRC)
      .map((path) => relative(SRC, path))
      .filter(
        (path) =>
          !path.startsWith(OWNER) &&
          WRITE.test(readFileSync(join(SRC, path), 'utf8')),
      );
    expect(offenders).toEqual([]);
  });

  it('moderation writes it (the check would see a move)', () => {
    const owned = sources(join(SRC, 'moderation')).filter((path) =>
      WRITE.test(readFileSync(path, 'utf8')),
    );
    expect(owned.length).toBeGreaterThan(0);
  });
});
