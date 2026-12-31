import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * The ledger is written by `ledger` alone and never changed (story 08-04, rule A5), read from the
 * source of `src/` and `prisma/` and from every other migration: what dependency-cruiser cannot see.
 * The database refuses the change too (migration 20261231200000_ledger); nothing here may switch its
 * triggers off, drop them or replace their functions. A later story that has to extend a check says so
 * here, by the name of its migration. SQL is read whatever its case.
 */
const API = join(dirname(fileURLToPath(import.meta.url)), '../..');
const MIGRATION = '20261231200000_ledger';
const CHANGE = 'update|updateMany|updateManyAndReturn|upsert|delete|deleteMany';
const WRITE = `create|createMany|createManyAndReturn|${CHANGE}`;
const TABLES = '(?:LedgerTransaction|LedgerEntry)';
const SCHEMA = '(?:"?\\w+"?\\s*\\.\\s*)?';
const sql = (verbs: string) => `(?:${verbs})\\s+${SCHEMA}"?${TABLES}\\b`;
/** Through the client, a relation of another model, or SQL. */
const WRITES = new RegExp(
  `\\.ledger(?:Transaction|Entry)\\s*\\.\\s*(?:${WRITE})\\s*\\(|\\b(?:ledgerEntries|shopLedgerEntries)\\s*:\\s*\\{\\s*(?:${WRITE}|connect|connectOrCreate|set|disconnect)\\b|${sql('INSERT\\s+INTO|UPDATE|DELETE\\s+FROM|TRUNCATE(?:\\s+TABLE)?')}`,
  'i',
);
const SQL_CHANGES = new RegExp(sql('UPDATE|DELETE\\s+FROM|TRUNCATE(?:\\s+TABLE)?'), 'i');
const CHANGES = new RegExp(`\\.ledger(?:Transaction|Entry)\\s*\\.\\s*(?:${CHANGE})\\s*\\(|${SQL_CHANGES.source}|\\bDO\\s+UPDATE\\b`, 'i');
/** Switching a trigger off, or dropping or replacing the ledger's own triggers and functions. */
const GUARDS_OFF = new RegExp(
  [
    'DISABLE\\s+TRIGGER',
    'session_replication_role',
    'DROP\\s+TRIGGER\\s+(?:IF\\s+EXISTS\\s+)?"?Ledger',
    `DROP\\s+FUNCTION\\s+(?:IF\\s+EXISTS\\s+)?${SCHEMA}"?binah_ledger`,
    'CREATE\\s+OR\\s+REPLACE\\s+(?:CONSTRAINT\\s+)?TRIGGER\\s+"?Ledger',
    `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+${SCHEMA}"?binah_ledger`,
  ].join('|'),
  'i',
);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'generated' ? [] : sources(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

const read = (path: string) => ({ path: relative(API, path).split(sep).join('/'), text: readFileSync(path, 'utf8') });
const files = ['src', 'prisma'].flatMap((dir) => sources(join(API, dir))).map(read);
/** Every migration but the ledger's own, which creates what the others may not touch. */
const migrations = readdirSync(join(API, 'prisma/migrations'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== MIGRATION)
  .map((entry) => read(join(API, 'prisma/migrations', entry.name, 'migration.sql')));
const matching = (pattern: RegExp, among = files) => among.filter(({ text }) => pattern.test(text)).map(({ path }) => path).sort();

describe('who writes the ledger (story 08-04)', () => {
  it('the detectors see what they look for, and not its look-alikes', () => {
    for (const write of ['tx.ledgerEntry.createMany({', 'INSERT INTO "LedgerTransaction" (', 'ledgerEntries: { create: [] }', 'TRUNCATE TABLE public."LedgerEntry"']) expect(WRITES.test(write), write).toBe(true);
    for (const read of ['db.ledgerEntry.aggregate({', 'SELECT * FROM "LedgerEntry"', 'ledgerEntries: { select: {} }']) expect(WRITES.test(read), read).toBe(false);
    for (const change of ['tx.ledgerEntry.updateMany({', 'DELETE FROM "LedgerTransaction"', 'ON CONFLICT ("id") DO UPDATE SET']) expect(CHANGES.test(change), change).toBe(true);
    expect(CHANGES.test('INSERT INTO "LedgerTransaction" ("id") VALUES (1) ON CONFLICT DO NOTHING')).toBe(false);
    for (const lower of ['update "LedgerEntry" set', 'delete from public."LedgerTransaction"', 'truncate "ledgerentry"']) expect(SQL_CHANGES.test(lower), lower).toBe(true);
    expect(WRITES.test('insert into "LedgerEntry" ('), 'in lower case').toBe(true);
    expect(WRITES.test('shopLedgerEntries: { connect: {} }')).toBe(true);
    for (const off of [
      'ALTER TABLE "LedgerEntry" DISABLE TRIGGER USER',
      "SET session_replication_role = 'replica'",
      'drop trigger if exists "LedgerEntry_append_only" on "LedgerEntry"',
      'DROP FUNCTION public.binah_ledger_forbid_change()',
      'create or replace function public.binah_ledger_check_transaction()',
      'CREATE OR REPLACE TRIGGER "LedgerEntry_balanced"',
      'CREATE OR REPLACE CONSTRAINT TRIGGER "LedgerTransaction_balanced"',
    ])
      expect(GUARDS_OFF.test(off), off).toBe(true);
    // Another table's trigger or function is not the ledger's.
    for (const other of ['DROP TRIGGER "BookEdition_search_text" ON "BookEdition"', 'CREATE OR REPLACE FUNCTION public.binah_normalise(value text)']) expect(GUARDS_OFF.test(other), other).toBe(false);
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

  it('nothing in the API switches a trigger off, nor drops or replaces the ledger’s guards', () => {
    expect(matching(GUARDS_OFF)).toEqual([]);
  });

  it('no other migration changes the ledger’s lines or touches its guards', () => {
    expect(migrations.length).toBeGreaterThan(50);
    expect(matching(SQL_CHANGES, migrations)).toEqual([]);
    expect(matching(GUARDS_OFF, migrations)).toEqual([]);
  });
});
