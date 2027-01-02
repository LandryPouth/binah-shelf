import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Story 18-04's boundary: `Rating` is written by `reputation/ratings` only (as dispute-writes.spec.ts
 * for the disputes). dependency-cruiser cannot see a Prisma model, so this reads the source of
 * `src/`: each write through the client or in SQL.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OWNER = `reputation${sep}ratings${sep}`;
const WRITE = /\.rating\s*\.\s*(?:create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)\s*\(|(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+"Rating"/;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

describe('rating writes (story 18-04): only reputation/ratings writes Rating', () => {
  it('the pattern sees a client write and an SQL one, never a read', () => {
    expect(WRITE.test('await tx.rating.create({ data })')).toBe(true);
    expect(WRITE.test('await tx.rating.updateMany({ where })')).toBe(true);
    expect(WRITE.test('DELETE FROM "Rating" WHERE "id" = $1')).toBe(true);
    expect(WRITE.test('UPDATE "Rating" SET "reply" = $1')).toBe(true);
    expect(WRITE.test('await tx.rating.findMany({})')).toBe(false);
    expect(WRITE.test('SELECT * FROM "Rating" r')).toBe(false);
  });

  it('no file outside reputation/ratings/ writes Rating, and one inside does', () => {
    const writers = sources(SRC)
      .map((path) => relative(SRC, path))
      .filter((path) => WRITE.test(readFileSync(join(SRC, path), 'utf8')));
    expect(writers.filter((path) => !path.startsWith(OWNER))).toEqual([]);
    expect(writers.length).toBeGreaterThan(0);
  });
});
