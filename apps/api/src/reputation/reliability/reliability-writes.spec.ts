import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Story 18-01's boundary: `ReliabilityFact` and `ReliabilityFault` are written by
 * `reputation/reliability` only (as report-writes.spec.ts for `ListingReport`). dependency-cruiser
 * cannot see a Prisma model, so this reads the source of `src/`: each write through the client or in SQL.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OWNER = `reputation${sep}reliability${sep}`;
const WRITE =
  /\.(?:reliabilityFact|reliabilityFault)\s*\.\s*(?:create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)\s*\(|(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+"Reliability(?:Fact|Fault)"/;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

describe('reliability writes (story 18-01): only reputation/reliability writes its two tables', () => {
  it('the pattern sees a client write and an SQL one, never a read', () => {
    expect(WRITE.test('await tx.reliabilityFact.createMany({ data })')).toBe(true);
    expect(WRITE.test('await tx.reliabilityFault.updateMany({ where })')).toBe(true);
    expect(WRITE.test('INSERT INTO "ReliabilityFault" ("id") VALUES ($1)')).toBe(true);
    expect(WRITE.test('DELETE FROM "ReliabilityFact" WHERE "orderId" = $1')).toBe(true);
    expect(WRITE.test('await tx.reliabilityFact.findMany({})')).toBe(false);
    expect(WRITE.test('SELECT 1 FROM "ReliabilityFact" FOR UPDATE')).toBe(false);
  });

  it('no file outside reputation/reliability/ writes them, and one inside does', () => {
    const writers = sources(SRC)
      .map((path) => relative(SRC, path))
      .filter((path) => WRITE.test(readFileSync(join(SRC, path), 'utf8')));
    expect(writers.length).toBeGreaterThan(0);
    expect(writers.filter((path) => !path.startsWith(OWNER))).toEqual([]);
  });
});
