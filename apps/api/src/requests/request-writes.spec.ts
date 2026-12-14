import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Epic 11's boundary (approved on 11/12/2026, story 11-01): reader requests, shop answers and shop visits (story 11-05) are written by `requests` only.
 * dependency-cruiser cannot see a Prisma model, so this reads the source of `src/` (as
 * orders-writes.spec.ts does): each write through the client or in SQL. The seed and the e2e tests
 * live outside `src/`.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const WRITE = 'create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany';
const OWNER = `requests${sep}`;
const CLIENT = ['bookRequest', 'requestAnswer', 'requestVisit'];
const TABLES = ['BookRequest', 'RequestAnswer', 'RequestVisit'];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

function writes(text: string): boolean {
  const viaClient = new RegExp(`\\.(?:${CLIENT.join('|')})\\s*\\.\\s*(?:${WRITE})\\s*\\(`);
  const viaSql = new RegExp(`(?:INSERT\\s+INTO|UPDATE|DELETE\\s+FROM)\\s+"(?:${TABLES.join('|')})"`);
  return viaClient.test(text) || viaSql.test(text);
}

describe('who writes reader requests and shop answers (epic 11 boundaries)', () => {
  const files = sources(SRC).map((path) => ({ path: relative(SRC, path), text: readFileSync(path, 'utf8') }));

  it('the detector sees client and SQL writes, and not reads', () => {
    expect(writes(`await tx.${CLIENT[0]}.create({ data })`)).toBe(true);
    expect(writes(`DELETE FROM "${TABLES[0]}" WHERE`)).toBe(true);
    expect(writes(`await tx.${CLIENT[0]}.findMany({ where })`)).toBe(false);
    expect(writes(`SELECT * FROM "${TABLES[0]}"`)).toBe(false);
  });

  it('only requests writes them', () => {
    expect(files.filter(({ path, text }) => !path.startsWith(OWNER) && writes(text)).map(({ path }) => path)).toEqual([]);
  });

  it('requests does write them (the check reads the right files)', () => {
    expect(files.some(({ path, text }) => path.startsWith(OWNER) && writes(text))).toBe(true);
  });
});
