import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DEMO_ORDERS,
  DEMO_RECOVERY_CODES,
  DEMO_SHOPS,
  DEMO_USERS,
  demoPassword,
  demoSeedRefusal,
  plannedCopies,
} from '../prisma/seed-demo.js';

type Book = {
  slug: string;
  title: string;
  isbn: string;
  language: 'en' | 'fr';
  rayon: 'BUSINESS' | 'ESSAIS';
  author: string;
  publisher: string | null;
  publishedYear: number | null;
};
const books = JSON.parse(
  readFileSync(
    join(import.meta.dirname, '..', 'prisma', 'seed-demo', 'books.json'),
    'utf8',
  ),
) as Book[];

describe('demo seed guard', () => {
  it('runs on the local development database', () => {
    expect(
      demoSeedRefusal('postgresql://u:p@localhost:5433/binah', {}),
    ).toBeNull();
  });

  it('refuses a test database, a remote one and production', () => {
    for (const name of [
      'binah_test',
      'binah2_test',
      'binah_e2e',
      'binah_s1007_test',
    ])
      expect(
        demoSeedRefusal(`postgresql://u:p@localhost:5433/${name}`, {}),
      ).toMatch(/test database/);
    expect(
      demoSeedRefusal('postgresql://u:p@db.example.com/binah', {}),
    ).toMatch(/not local/);
    expect(
      demoSeedRefusal('postgresql://u:p@localhost:5433/binah', {
        NODE_ENV: 'production',
      }),
    ).toMatch(/production/);
  });
});

describe('demo seed password', () => {
  it('comes from DEMO_SEED_PASSWORD only, never a default', () => {
    expect(() => demoPassword({})).toThrow(/DEMO_SEED_PASSWORD/);
    expect(() => demoPassword({ DEMO_SEED_PASSWORD: ' short ' })).toThrow(
      /8 characters/,
    );
    expect(demoPassword({ DEMO_SEED_PASSWORD: ' long-enough ' })).toBe(
      'long-enough',
    );
  });
});

describe('demo seed data', () => {
  it('books: real ISBN-13s, one per book, unique slugs, two languages', () => {
    const checksum = (isbn: string) =>
      isbn
        .split('')
        .reduce((sum, d, i) => sum + Number(d) * (i % 2 ? 3 : 1), 0) %
        10 ===
      0;
    expect(books.length).toBeGreaterThanOrEqual(150);
    expect(
      books.every((b) => /^97[89]\d{10}$/.test(b.isbn) && checksum(b.isbn)),
    ).toBe(true);
    expect(new Set(books.map((b) => b.isbn)).size).toBe(books.length);
    expect(new Set(books.map((b) => b.slug)).size).toBe(books.length);
    expect(books.some((b) => b.language === 'fr')).toBe(true);
    expect(books.some((b) => b.language === 'en')).toBe(true);
  });

  it('copies: within the listing bounds, the same on every run, the student kiosk used only', () => {
    for (const book of books) {
      const copies = plannedCopies(book);
      expect(copies).toEqual(plannedCopies(book));
      for (const copy of copies) {
        expect(copy.priceXaf).toBeGreaterThanOrEqual(500);
        expect(copy.priceXaf).toBeLessThanOrEqual(500_000);
        expect(copy.quantity).toBeGreaterThanOrEqual(0);
        if (copy.shop.slug === 'kiosque-ngoa-ekelle')
          expect(copy.condition).not.toBe('NEW');
        if (copy.condition === 'NEW') expect(copy.photo).toBeNull();
      }
      // One copy per shop and condition: the seed finds a copy again by them.
      expect(
        new Set(copies.map((c) => `${c.shop.slug}|${c.condition}`)).size,
      ).toBe(copies.length);
    }
  });

  it('accounts and shops: demo addresses and numbers only, a district in one zone per shop', () => {
    expect(DEMO_USERS.every((u) => u.email.endsWith('@demo.binah.test'))).toBe(
      true,
    );
    for (const shop of DEMO_SHOPS) {
      expect(shop.phone).toMatch(/^\+237600000\d{3}$/);
      const districts = (shop.zones ?? []).flatMap((z) =>
        z.districts.map((d) => d.toLowerCase()),
      );
      expect(new Set(districts).size).toBe(districts.length);
      expect(shop.tagline.length).toBeLessThanOrEqual(120);
      expect(DEMO_USERS.some((u) => u.key === shop.owner)).toBe(true);
    }
  });

  it('admin recovery codes have the shape the app hands out', () => {
    // The shape of identity's recovery codes (story 10-07): 10 characters, no 0/O/1/I/L.
    expect(DEMO_RECOVERY_CODES).toHaveLength(10);
    expect(new Set(DEMO_RECOVERY_CODES).size).toBe(10);
    for (const code of DEMO_RECOVERY_CODES)
      expect(code).toMatch(/^[2-9A-HJKMNP-Z]{10}$/);
  });

  it('orders cover every state a reader or a seller can see', () => {
    expect(new Set(DEMO_ORDERS.map((o) => o.status))).toEqual(
      new Set([
        'PAID',
        'ACCEPTED',
        'READY_FOR_HANDOVER',
        'HANDED_OVER',
        'CANCELLED',
        'PAYMENT_EXPIRED',
      ]),
    );
  });
});
