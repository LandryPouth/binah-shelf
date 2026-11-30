import { pathToFileURL } from 'node:url';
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

/**
 * Stand-ins for a seller's photo of a used copy on a table (`apps/web/public/seed/listings/`,
 * sources and licences in its README). New copies keep the generated cover (a new copy's
 * photo may be the edition's cover, FAQ of `Aide`), so results read as the mix the product
 * will have. Each used copy in stock has its own photo, picked so that two copies side by
 * side (or one apart) in the results of common searches (oyono, beyala, amal, mongo, « l »,
 * « de »…) never show the same one; a copy not listed takes the next photo in turn.
 */
const SEED_PHOTOS = [
  'used-book-and-coffee',
  'old-books-tape-measure',
  'paperback-stack-on-wood',
  'open-old-book-on-desk',
  'spines-stack-by-window',
  'open-book-apples',
] as const;
type SeedPhoto = (typeof SEED_PHOTOS)[number];

/** `book|shop|condition` → its photo. */
const PHOTO_OF: Record<string, SeedPhoto> = {
  'chemin-d-europe|les-bouquins-d-essos|GOOD': 'old-books-tape-measure',
  'l-enfant-noir|rive-du-wouri|GOOD': 'used-book-and-coffee',
  'le-pauvre-christ-de-bomba|l-escale|GOOD': 'used-book-and-coffee',
  'le-vieux-negre-et-la-medaille|feuillets|GOOD': 'spines-stack-by-window',
  'le-vieux-negre-et-la-medaille|les-bouquins-d-essos|FAIR': 'paperback-stack-on-wood',
  'mission-terminee|kiosque-mokolo|GOOD': 'old-books-tape-measure',
  'munyal|rive-du-wouri|LIKE_NEW': 'paperback-stack-on-wood',
  'sous-la-cendre-le-feu|feuillets|GOOD': 'open-old-book-on-desk',
  'temps-de-chien|feuillets|LIKE_NEW': 'open-book-apples',
  'trois-pretendants-un-mari|kiosque-mokolo|FAIR': 'used-book-and-coffee',
  'trois-pretendants-un-mari|la-petite-bibliotheque|GOOD': 'open-book-apples',
  'tu-t-appelleras-tanga|la-petite-bibliotheque|LIKE_NEW': 'open-old-book-on-desk',
  'une-si-longue-lettre|les-bouquins-d-essos|GOOD': 'old-books-tape-measure',
  'une-vie-de-boy|feuillets|FAIR': 'open-old-book-on-desk',
  'une-vie-de-boy|kiosque-mokolo|GOOD': 'paperback-stack-on-wood',
  'ville-cruelle|les-bouquins-d-essos|LIKE_NEW': 'spines-stack-by-window',
};

const seedPhotoUrl = (name: SeedPhoto) => `/seed/listings/${name}.webp`;

/**
 * The seed overwrites names, prices and stock of whatever shares its slugs (« page-237 »
 * is a real shop's name): it only runs on a local database. A remote one needs
 * SEED_ALLOW=1; production needs its own SEED_ALLOW_PRODUCTION=1 on top, checked first, so
 * the flag a developer sets for a remote dev database never opens production. The host is
 * the one the driver connects to: a `host=` (or `hostaddr=`) parameter, which libpq and
 * node-postgres let override the URL's host, is refused outright.
 */
export function seedRefusal(connectionString: string, env: NodeJS.ProcessEnv): string | null {
  if (env.NODE_ENV === 'production' && env.SEED_ALLOW_PRODUCTION !== '1') return 'NODE_ENV is production (SEED_ALLOW_PRODUCTION=1 to seed it anyway)';
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    return 'DATABASE_URL is not a URL';
  }
  for (const name of url.searchParams.keys()) {
    if (['host', 'hostaddr'].includes(name.toLowerCase())) return `DATABASE_URL sets the host through ?${name}=`;
  }
  if (env.SEED_ALLOW === '1') return null;
  const host = url.hostname;
  return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host) ? null : `database host ${host} is not local (SEED_ALLOW=1 to seed it anyway)`;
}

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is missing');
  const refusal = seedRefusal(connectionString, process.env);
  if (refusal) throw new Error(`Seed refused: ${refusal}`);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const storeIds = new Map<string, string>();
    for (const { slug, name, district } of STORES) {
      const store = await prisma.store.upsert({ where: { slug }, update: { name, district }, create: { slug, name, district } });
      storeIds.set(slug, store.id);
    }
    let usedCopies = 0;
    for (const { slug, title, author, isbn, copies: listings } of BOOKS) {
      // A book the seed gives no ISBN keeps the one it already has.
      const book = await prisma.book.upsert({
        where: { slug },
        update: isbn === undefined ? { title, author } : { title, author, isbn },
        create: { slug, title, author, isbn: isbn ?? null },
      });
      for (const [storeSlug, priceXaf, condition, quantity] of listings) {
        const storeId = storeIds.get(storeSlug)!;
        const photoUrl =
          condition === NEW
            ? null
            : seedPhotoUrl(PHOTO_OF[`${slug}|${storeSlug}|${condition}`] ?? SEED_PHOTOS[usedCopies++ % SEED_PHOTOS.length]!);
        const existing = await prisma.listing.findFirst({ where: { bookId: book.id, storeId, condition } });
        if (existing) await prisma.listing.update({ where: { id: existing.id }, data: { priceXaf, quantity, photoUrl } });
        else await prisma.listing.create({ data: { bookId: book.id, storeId, priceXaf, condition, quantity, photoUrl } });
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

// Run only as a script (`prisma db seed`), not when a test imports seedRefusal.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
