import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * The ledger is written by `ledger` alone and never changed (story 08-04, rule A5), read from the
 * source of `src/` and `prisma/`: what dependency-cruiser cannot see. The database refuses the change
 * too (migration 20261231200000_ledger); nothing here may switch its triggers off.
 */
const API = join(dirname(fileURLToPath(import.meta.url)), '../..');
const CHANGE = 'update|updateMany|updateManyAndReturn|upsert|delete|deleteMany';
const WRITE = `create|createMany|createManyAndReturn|${CHANGE}`;
const TABLES = '(?:LedgerTransaction|LedgerEntry)';
const sql = (verbs: string) => `(?:${verbs})\\s+(?:"?\\w+"?\\s*\\.\\s*)?"?${TABLES}\\b`;
/** Through the client, a relation of another model, or SQL. */
const WRITES = new RegExp(
  `\\.ledger(?:Transaction|Entry)\\s*\\.\\s*(?:${WRITE})\\s*\\(|\\bledgerEntries\\s*:\\s*\\{\\s*(?:${WRITE}|connect|connectOrCreate|set|disconnect)\\b|${sql('INSERT\\s+INTO|UPDATE|DELETE\\s+FROM|TRUNCATE(?:\\s+TABLE)?')}`,
);
const CHANGES = new RegExp(`\\.ledger(?:Transaction|Entry)\\s*\\.\\s*(?:${CHANGE})\\s*\\(|${sql('UPDATE|DELETE\\s+FROM|TRUNCATE(?:\\s+TABLE)?')}|\\bDO\\s+UPDATE\\b`);
const TRIGGERS_OFF = /DISABLE\s+TRIGGER|session_replication_role/i;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

const files = ['src', 'prisma'].flatMap((dir) => sources(join(API, dir))).map((path) => ({ path: relative(API, path).split(sep).join('/'), text: readFileSync(path, 'utf8') }));
const matching = (pattern: RegExp) => files.filter(({ text }) => pattern.test(text)).map(({ path }) => path).sort();

describe('who writes the ledger (story 08-04)', () => {
  it('the detectors see what they look for, and not its look-alikes', () => {
    for (const write of ['tx.ledgerEntry.createMany({', 'INSERT INTO "LedgerTransaction" (', 'ledgerEntries: { create: [] }', 'TRUNCATE TABLE public."LedgerEntry"']) expect(WRITES.test(write), write).toBe(true);
    for (const read of ['db.ledgerEntry.aggregate({', 'SELECT * FROM "LedgerEntry"', 'ledgerEntries: { select: {} }']) expect(WRITES.test(read), read).toBe(false);
    for (const change of ['tx.ledgerEntry.updateMany({', 'DELETE FROM "LedgerTransaction"', 'ON CONFLICT ("id") DO UPDATE SET']) expect(CHANGES.test(change), change).toBe(true);
    expect(CHANGES.test('INSERT INTO "LedgerTransaction" ("id") VALUES (1) ON CONFLICT DO NOTHING')).toBe(false);
    expect(TRIGGERS_OFF.test('ALTER TABLE "LedgerEntry" DISABLE TRIGGER USER')).toBe(true);
    expect(TRIGGERS_OFF.test("SET session_replication_role = 'replica'")).toBe(true);
  });

  it('only ledger writes LedgerTransaction and LedgerEntry', () => {
    const writers = matching(WRITES);
    expect(writers.length).toBeGreaterThan(0);
    expect(writers.filter((path) => !path.startsWith('src/ledger/'))).toEqual([]);
  });

  it('and it never updates, deletes nor truncates them', () => {
    const own = files.filter(({ path }) => path.startsWith('src/ledger/'));
    expect(own.length).toBeGreaterThan(0);
    // Changes of these two tables from anywhere else are writes, caught above.
    expect(own.filter(({ text }) => CHANGES.test(text)).map(({ path }) => path)).toEqual([]);
  });

  it('nothing in the API switches a trigger off', () => {
    expect(matching(TRIGGERS_OFF)).toEqual([]);
  });
});
