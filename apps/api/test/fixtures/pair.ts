import { randomInt, randomUUID } from 'node:crypto';
import type { City, Rayon } from '../../src/generated/prisma/enums.js';
import { createAlias, removeAlias } from '../../src/catalog/title-aliases/title-aliases.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { createWork } from './works.js';

/*
 * Story 15-14's pair, as its acceptance criteria name it: « Une vie de boy » (fr) in two shops at
 * 3 500 and 4 000, « Houseboy » (en) in a third at 2 500, one author, one rayon, each edition with
 * its own cover, joined by an open source (`createAlias`, never by writing `workId`). Titles carry a
 * random tag so a suite's pairs never group with another's.
 */

const letters = (n = 6) => Array.from({ length: n }, () => 'abcdefghijklmnopqrstuvwxyz'[randomInt(26)]).join('');

/** A random ISBN-13 with its check digit. */
export function isbn13(): string {
  const body = `978${Array.from({ length: 9 }, () => randomInt(10)).join('')}`;
  const sum = [...body].reduce((total, digit, i) => total + Number(digit) * (i % 2 === 0 ? 1 : 3), 0);
  return `${body}${(10 - (sum % 10)) % 10}`;
}

export const coverUrl = (isbn: string) => `https://res.cloudinary.com/binah-test/image/upload/v1/binah-test/covers/${isbn}.jpg`;

export function pairWorld(prefix: string, prisma: () => PrismaService) {
  const isbns: string[] = [];

  async function shop(name = 'Boutique', city: City = 'YAOUNDE') {
    return prisma().store.create({ data: { slug: `${prefix}${randomUUID().slice(0, 8)}`, name: `${name} ${letters(4)}`, district: 'Bastos', city } });
  }

  /** One printing and its edition, with a FOUND cover unless `cover` is false. */
  async function printing(title: string, author: string, language: string | null, { rayon = 'ROMANS' as Rayon | null, cover = true } = {}) {
    const isbn = isbn13();
    const made = await createWork(prisma(), { slug: `${prefix}${randomUUID().slice(0, 12)}`, title, author, language, rayon }, { isbn });
    if (cover) {
      isbns.push(isbn);
      await prisma().editionCover.create({ data: { isbn, status: 'FOUND', source: 'OPEN_LIBRARY', sourceId: '1', publicId: `binah-test/covers/${isbn}`, width: 400, height: 600, url: coverUrl(isbn), checkedAt: new Date() } });
    }
    return { ...made, isbn, cover: cover ? coverUrl(isbn) : null };
  }
  type Printing = Awaited<ReturnType<typeof printing>>;

  function copy(of: Printing, storeId: string, priceXaf: number, data: { createdAt?: Date; publishedAt?: Date; quantity?: number; condition?: 'NEW' | 'GOOD'; photoUrl?: string } = {}) {
    return prisma().listing.create({ data: { bookId: of.id, editionId: of.editionId, storeId, priceXaf, condition: 'GOOD', quantity: 1, ...data } });
  }

  /** An open source says `other` is `from` under another title: one work (story 15-12). */
  async function join(from: { id: string }, other: { title: string; language: string | null }) {
    const made = await prisma().$transaction((tx) =>
      createAlias(tx, from.id, { title: other.title, language: other.language!, source: 'OPEN_LIBRARY', sourceRef: '/books/OL1M', kind: 'TRANSLATION' }),
    );
    return made.aliasId!;
  }

  /** « Retirer ce titre » by `adminId`: two books again. */
  const separate = (aliasId: string, adminId: string) => prisma().$transaction((tx) => removeAlias(tx, aliasId, adminId));

  async function pair({ linked = true, rayon = 'ROMANS' as Rayon, frCover = true, enCover = true, createdAt = undefined as Date | undefined } = {}) {
    const tag = letters();
    const author = `Ferdinand Oyono ${tag}`;
    const fr = await printing(`Une vie de boy ${tag}`, author, 'fr', { rayon, cover: frCover });
    const en = await printing(`Houseboy ${tag}`, author, 'en', { rayon, cover: enCover });
    const shops = { one: await shop(), two: await shop(), three: await shop() };
    const dated = createdAt ? { createdAt, publishedAt: createdAt } : {};
    const copies = {
      first: await copy(fr, shops.one.id, 3500, dated),
      second: await copy(fr, shops.two.id, 4000, dated),
      english: await copy(en, shops.three.id, 2500, dated),
    };
    const aliasId = linked ? await join(fr, en) : null;
    return { tag, author, fr, en, shops, copies, aliasId };
  }

  /** Everything made here and by the caller under `prefix` (books and shops), covers included. */
  async function cleanUp(): Promise<void> {
    await prisma().listing.deleteMany({ where: { book: { slug: { startsWith: prefix } } } });
    await prisma().listing.deleteMany({ where: { store: { slug: { startsWith: prefix } } } });
    await prisma().book.deleteMany({ where: { slug: { startsWith: prefix } } });
    await prisma().store.deleteMany({ where: { slug: { startsWith: prefix } } });
    if (isbns.length > 0) await prisma().editionCover.deleteMany({ where: { isbn: { in: isbns.splice(0) } } });
  }

  return { shop, printing, copy, join, separate, pair, cleanUp };
}
