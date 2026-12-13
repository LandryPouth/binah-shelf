import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Epic 12's boundary (story 12-05, R9): `TranslationMemory`, `TranslationUsage` and
 * `TranslationSwitch` are written by `translation` only. dependency-cruiser cannot see a Prisma
 * model, so this reads the source of `src/` (as inventory-writes.spec.ts does): each write
 * through the client (`x.translationUsage.create(…)`, `update`, `upsert`, `delete`, their `Many`)
 * or in SQL (`INSERT INTO`, `UPDATE`, `DELETE FROM`, `TRUNCATE` the table). The seed and the e2e
 * tests live outside `src/`.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const OWNER = `translation${sep}`;
const CLIENT_WRITE =
  /\.\s*(?:translationMemory|translationUsage|translationSwitch)\s*\.\s*(?:create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)\s*\(/;
// The table quoted or not, with or without its schema (`"public"."TranslationUsage"`, `public.…`).
const SQL_WRITE =
  /(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?)\s+(?:"?\w+"?\s*\.\s*)?"?(?:TranslationMemory|TranslationUsage|TranslationSwitch)\b/i;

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

/** Whether `text` writes one of the translation tables. */
export function writesTranslationTables(text: string): boolean {
  return CLIENT_WRITE.test(text) || SQL_WRITE.test(text);
}

describe('translation tables are written by translation only (story 12-05, R9)', () => {
  it('no file outside src/translation writes TranslationMemory, TranslationUsage or TranslationSwitch', () => {
    const offenders = sources(SRC)
      .filter((path) => !relative(SRC, path).startsWith(OWNER))
      .filter((path) => writesTranslationTables(readFileSync(path, 'utf8')))
      .map((path) => relative(SRC, path));
    expect(offenders).toEqual([]);
  });

  it('the translation module does write them (the scan is not blind)', () => {
    const owned = sources(join(SRC, 'translation')).filter((path) =>
      writesTranslationTables(readFileSync(path, 'utf8')),
    );
    expect(owned.map((path) => relative(SRC, path)).sort()).toEqual([
      join('translation', 'prisma-translation.store.ts'),
      join('translation', 'prisma-usage-ledger.ts'),
      join('translation', 'translation-switch.service.ts'),
    ]);
  });

  it.each([
    ['a client write', 'await prisma.translationUsage.upsert({ where })'],
    ['a client write with spaces', 'tx . translationSwitch . update ({})'],
    [
      'an SQL insert',
      'Prisma.sql`INSERT INTO "TranslationMemory" ("key") VALUES (1)`',
    ],
    ['an SQL delete', 'DELETE FROM "TranslationUsage" WHERE true'],
    ['a truncate', 'TRUNCATE TABLE "TranslationSwitch"'],
    [
      'an SQL insert with the schema',
      'INSERT INTO "public"."TranslationUsage" ("day") VALUES (1)',
    ],
    [
      'an SQL update with an unquoted schema',
      'UPDATE public."TranslationSwitch" SET "enabled" = true',
    ],
    [
      'an SQL delete of an unquoted table',
      'DELETE FROM TranslationMemory WHERE true',
    ],
  ])('sees %s', (_, text) => {
    expect(writesTranslationTables(text)).toBe(true);
  });

  it.each([
    ['a read', 'prisma.translationUsage.findMany({})'],
    ['an aggregate', 'prisma.translationUsage.aggregate({})'],
    ['an SQL select', 'SELECT * FROM "TranslationSwitch"'],
  ])('lets %s pass', (_, text) => {
    expect(writesTranslationTables(text)).toBe(false);
  });
});
