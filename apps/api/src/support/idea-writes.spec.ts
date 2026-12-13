import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Epic 10's boundary: `Idea` is written by `support` only. dependency-cruiser cannot see a
 * Prisma model, so this reads the source of `src/` (as inventory-writes.spec.ts does): each write
 * through the client (`x.idea.create(…)`, `update`, `upsert`, `delete`, their `Many`) or in SQL
 * (`INSERT INTO`, `UPDATE`, `DELETE FROM` "Idea"). The seed and the e2e tests live outside `src/`.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const OWNER = `support${sep}`;
const WRITE = /\.idea\s*\.\s*(?:create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)\s*\(|(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+"Idea"/;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

describe('Idea writes (epic 10): only support writes Idea', () => {
  it('the pattern sees a client write and an SQL one', () => {
    expect(WRITE.test('await tx.idea.updateMany({ where })')).toBe(true);
    expect(WRITE.test('UPDATE "Idea" SET "readAt" = now()')).toBe(true);
    expect(WRITE.test('await tx.idea.findMany({})')).toBe(false);
  });

  it('no file outside support/ writes Idea', () => {
    const offenders = sources(SRC)
      .map((path) => relative(SRC, path))
      .filter((path) => !path.startsWith(OWNER) && WRITE.test(readFileSync(join(SRC, path), 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('support writes it (the check would see a move)', () => {
    const owned = sources(join(SRC, 'support')).filter((path) => WRITE.test(readFileSync(path, 'utf8')));
    expect(owned.length).toBeGreaterThan(0);
  });
});
