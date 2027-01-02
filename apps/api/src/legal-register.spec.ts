import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Story 13-03: `docs/legal/registre-des-traitements.md` names every table holding personal data.
 * A model is personal when `schema.prisma` marks it `/// @personal`; one that holds none is listed
 * below. A new model fails here until it is one or the other.
 */
const NO_PERSONAL_DATA = [
  'Book',
  'BookEdition',
  'BookOfferSummary',
  'BookStockSummary',
  'BookTitleAliasClaim',
  'BookTitleAliasVoucher',
  'CoverCandidate',
  'DeliveryZone',
  'EditionCover',
  'IsbnFacts',
  'MoneyOutGate',
  'PickupHours',
  'ReconciliationRun',
  'RequestAnswer',
  'RequestVisit',
  'WorkOfferSummary',
  'WorkStockSummary',
];

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

/** Each model of the schema, with whether the comment lines right above it mark it personal. */
function models(): { name: string; personal: boolean }[] {
  const schema = read('../prisma/schema.prisma');
  return [...schema.matchAll(/((?:^\/\/.*\n)*)^model (\w+) \{/gm)].map(([, comments, name]) => ({
    name: name!,
    personal: /^\/\/\/ @personal$/m.test(comments!),
  }));
}

/** The register's rows: the cells of every table line but the headers and the rules under them. */
function rows(): string[][] {
  const lines = read('../../../docs/legal/registre-des-traitements.md').split('\n');
  return lines
    .filter((line, i) => line.startsWith('|') && !/^\|[\s:|-]+\|$/.test(line) && !/^\|[\s:|-]+\|$/.test(lines[i + 1] ?? ''))
    .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
}

describe('the processing register (story 13-03)', () => {
  it('every model of the schema is marked personal or listed as holding none, never both', () => {
    const all = models();
    expect(all.length).toBeGreaterThan(50);
    expect(all.filter((m) => !m.personal && !NO_PERSONAL_DATA.includes(m.name)).map((m) => m.name)).toEqual([]);
    expect(all.filter((m) => m.personal && NO_PERSONAL_DATA.includes(m.name)).map((m) => m.name)).toEqual([]);
    expect(NO_PERSONAL_DATA.filter((name) => !all.some((m) => m.name === name))).toEqual([]);
  });

  it('names every model marked personal in a row', () => {
    const tables = rows().map((cells) => cells[1] ?? '');
    const missing = models()
      .filter((m) => m.personal && !tables.some((cell) => cell.includes(`\`${m.name}\``)))
      .map((m) => m.name);
    expect(missing).toEqual([]);
  });

  it('fills every column of every row, and names no table the schema lacks', () => {
    const known = models().map((m) => m.name);
    expect(rows().length).toBeGreaterThanOrEqual(12);
    for (const cells of rows()) {
      expect(cells).toHaveLength(9);
      expect(cells.filter((cell) => !cell)).toEqual([]);
      const named = [...cells[1]!.matchAll(/`(\w+)`/g)].map(([, name]) => name!);
      expect(named.filter((name) => !known.includes(name))).toEqual([]);
    }
  });
});
