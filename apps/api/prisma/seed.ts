import { PrismaPg } from '@prisma/adapter-pg';
import { BookCondition, PrismaClient } from '../src/generated/prisma/client.js';

/**
 * Development seed: the catalogue of the mockup boards (Recherche, Recherche-mobile,
 * Main) — 8 bookshops, 22 books, new and used copies, some sold out. Idempotent:
 * shops and books are upserted by slug, a copy by (book, shop, condition).
 */

const STORES = [
  { slug: 'page-237', name: 'Page 237', district: 'Bastos' },
  { slug: 'les-bouquins-d-essos', name: 'Les Bouquins d’Essos', district: 'Essos' },
  { slug: 'kiosque-mokolo', name: 'Kiosque Mokolo', district: 'Mokolo' },
  { slug: 'feuillets', name: 'Feuillets', district: 'Mvog-Ada' },
  { slug: 'la-petite-bibliotheque', name: 'La Petite Bibliothèque', district: 'Biyem-Assi' },
  { slug: 'le-comptoir-d-akwa', name: 'Le Comptoir d’Akwa', district: 'Akwa' },
  { slug: 'rive-du-wouri', name: 'Rive du Wouri', district: 'Bonanjo' },
  { slug: 'l-escale', name: 'L’Escale', district: 'Bonapriso' },
] as const;
type StoreSlug = (typeof STORES)[number]['slug'];

const { NEW, LIKE_NEW, GOOD, FAIR } = BookCondition;
type Copy = [store: StoreSlug, priceXaf: number, condition: BookCondition, quantity: number];

const BOOKS: Array<{ slug: string; title: string; author: string; isbn?: string; copies: Copy[] }> = [
  // Kept as in epic 01: one copy, at Page 237 (books.e2e-spec.ts reads it).
  { slug: 'les-impatientes', title: 'Les Impatientes', author: 'Djaïli Amadou Amal', copies: [['page-237', 7500, NEW, 3]] },
  {
    slug: 'une-vie-de-boy',
    title: 'Une vie de boy',
    author: 'Ferdinand Oyono',
    copies: [['kiosque-mokolo', 3000, GOOD, 2], ['feuillets', 2000, FAIR, 1], ['page-237', 4500, NEW, 4], ['l-escale', 2500, GOOD, 0]],
  },
  {
    slug: 'le-vieux-negre-et-la-medaille',
    title: 'Le Vieux Nègre et la médaille',
    author: 'Ferdinand Oyono',
    isbn: '978-2-490155-00-0',
    copies: [['page-237', 4500, NEW, 2], ['les-bouquins-d-essos', 1500, FAIR, 1], ['feuillets', 3500, GOOD, 1]],
  },
  {
    slug: 'chemin-d-europe',
    title: 'Chemin d’Europe',
    author: 'Ferdinand Oyono',
    copies: [['les-bouquins-d-essos', 2800, GOOD, 1], ['feuillets', 2600, FAIR, 0]],
  },
  {
    slug: 'une-vie-de-boy-edition-scolaire',
    title: 'Une vie de boy — édition scolaire',
    author: 'Ferdinand Oyono',
    copies: [['la-petite-bibliotheque', 3500, NEW, 6]],
  },
  { slug: 'le-pandemonium', title: 'Le Pandémonium', author: 'Ferdinand Oyono', copies: [['le-comptoir-d-akwa', 6000, NEW, 1]] },
  { slug: 'oyono-une-lecture', title: 'Oyono, une lecture', author: 'Collectif', copies: [['page-237', 7000, NEW, 2]] },
  { slug: 'ville-cruelle', title: 'Ville cruelle', author: 'Eza Boto', copies: [['rive-du-wouri', 3500, NEW, 2], ['les-bouquins-d-essos', 2500, LIKE_NEW, 1]] },
  { slug: 'mission-terminee', title: 'Mission terminée', author: 'Mongo Beti', copies: [['kiosque-mokolo', 2500, GOOD, 1]] },
  {
    slug: 'le-pauvre-christ-de-bomba',
    title: 'Le Pauvre Christ de Bomba',
    author: 'Mongo Beti',
    copies: [['page-237', 6500, NEW, 2], ['l-escale', 3000, GOOD, 1]],
  },
  // Sold out everywhere: never a search result.
  { slug: 'perpetue', title: 'Perpétue et l’habitude du malheur', author: 'Mongo Beti', copies: [['kiosque-mokolo', 2800, GOOD, 0]] },
  { slug: 'munyal', title: 'Munyal, les larmes de la patience', author: 'Djaïli Amadou Amal', copies: [['page-237', 6000, NEW, 3], ['rive-du-wouri', 4000, LIKE_NEW, 1]] },
  { slug: 'walaande', title: 'Walaande, l’art de partager un mari', author: 'Djaïli Amadou Amal', copies: [['le-comptoir-d-akwa', 5500, NEW, 2]] },
  { slug: 'coeur-du-sahel', title: 'Cœur du Sahel', author: 'Djaïli Amadou Amal', copies: [['page-237', 9000, NEW, 5], ['l-escale', 8500, NEW, 2]] },
  { slug: 'tu-t-appelleras-tanga', title: 'Tu t’appelleras Tanga', author: 'Calixthe Beyala', copies: [['la-petite-bibliotheque', 4000, LIKE_NEW, 1]] },
  {
    slug: 'trois-pretendants-un-mari',
    title: 'Trois prétendants… un mari',
    author: 'Guillaume Oyônô Mbia',
    copies: [['la-petite-bibliotheque', 2500, GOOD, 3], ['kiosque-mokolo', 1800, FAIR, 1]],
  },
  { slug: 'sous-la-cendre-le-feu', title: 'Sous la cendre le feu', author: 'Évelyne Mpoudi Ngolle', copies: [['feuillets', 3200, GOOD, 1]] },
  { slug: 'l-enfant-noir', title: 'L’Enfant noir', author: 'Camara Laye', copies: [['rive-du-wouri', 3000, GOOD, 2], ['la-petite-bibliotheque', 3800, NEW, 4]] },
  { slug: 'une-si-longue-lettre', title: 'Une si longue lettre', author: 'Mariama Bâ', copies: [['les-bouquins-d-essos', 2200, GOOD, 1], ['page-237', 4800, NEW, 2]] },
  { slug: 'le-ventre-de-l-atlantique', title: 'Le Ventre de l’Atlantique', author: 'Fatou Diome', copies: [['le-comptoir-d-akwa', 7500, NEW, 1]] },
  { slug: 'petit-pays', title: 'Petit Pays', author: 'Gaël Faye', copies: [['l-escale', 8000, NEW, 3], ['rive-du-wouri', 5000, LIKE_NEW, 0]] },
  { slug: 'temps-de-chien', title: 'Temps de chien', author: 'Patrice Nganang', copies: [['feuillets', 4200, LIKE_NEW, 1]] },
];

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is missing');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const storeIds = new Map<string, string>();
    for (const { slug, name, district } of STORES) {
      const store = await prisma.store.upsert({ where: { slug }, update: { name, district }, create: { slug, name, district } });
      storeIds.set(slug, store.id);
    }
    for (const { slug, title, author, isbn = null, copies: listings } of BOOKS) {
      const book = await prisma.book.upsert({
        where: { slug },
        update: { title, author, isbn },
        create: { slug, title, author, isbn },
      });
      for (const [storeSlug, priceXaf, condition, quantity] of listings) {
        const storeId = storeIds.get(storeSlug)!;
        const existing = await prisma.listing.findFirst({ where: { bookId: book.id, storeId, condition } });
        if (existing) await prisma.listing.update({ where: { id: existing.id }, data: { priceXaf, quantity } });
        else await prisma.listing.create({ data: { bookId: book.id, storeId, priceXaf, condition, quantity } });
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

await main();
