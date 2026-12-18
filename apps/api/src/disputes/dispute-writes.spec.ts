import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Story 09-04's boundary: `Dispute`, `DisputeMessage` and `DisputePhoto` are written by `disputes`
 * only (as report-writes.spec.ts for `ListingReport`). dependency-cruiser cannot see a Prisma model,
 * so this reads the source of `src/`: each write through the client or in SQL. A photo row going with
 * its upload (the photo cleanup of `listings`, by cascade) is the database's, not a write here.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const OWNER = `disputes${sep}`;
const WRITE =
  /\.(?:dispute|disputeMessage|disputePhoto)\s*\.\s*(?:create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)\s*\(|(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+"Dispute(?:Message|Photo)?"/;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

describe('dispute writes (story 09-04): only disputes writes its three tables', () => {
  it('the pattern sees a client write and an SQL one, never a read', () => {
    expect(WRITE.test('await tx.dispute.update({ where })')).toBe(true);
    expect(WRITE.test('await tx.disputeMessage.create({ data })')).toBe(true);
    expect(WRITE.test('DELETE FROM "DisputePhoto" WHERE "id" = $1')).toBe(true);
    expect(WRITE.test('UPDATE "Dispute" SET "status" = $1')).toBe(true);
    expect(WRITE.test('await tx.dispute.findMany({})')).toBe(false);
    expect(WRITE.test('SELECT 1 FROM "DisputePhoto" x')).toBe(false);
  });

  it('no file outside disputes/ writes Dispute, DisputeMessage or DisputePhoto', () => {
    const offenders = sources(SRC)
      .map((path) => relative(SRC, path))
      .filter((path) => !path.startsWith(OWNER) && WRITE.test(readFileSync(join(SRC, path), 'utf8')));
    expect(offenders).toEqual([]);
  });
});
