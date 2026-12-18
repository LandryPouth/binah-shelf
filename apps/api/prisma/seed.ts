import { pathToFileURL } from 'node:url';
import { connectionHost, MALFORMED_PRODUCTION_DB_HOST, productionDatabaseHost, sameDatabaseEndpoint } from '../src/common/config/database-host.js';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  BookCondition,
  BookFormat,
  City,
  PrismaClient,
  Rayon,
} from '../src/generated/prisma/client.js';

/**
 * Development seed: the catalogue of the mockup boards (Recherche, Recherche-mobile,
 * Main, Livre) — 8 bookshops in Yaoundé and Douala, 28 books across the seven rayons, in
 * French and English, new and used copies in the five conditions, some sold out. Idempotent:
 * shops (ownerless ones only: a slug an account holds is skipped with a warning) and books are
 * upserted by slug, a copy by (book, shop, condition).
 */

const { YAOUNDE, DOUALA } = City;
const STORES = [
  { slug: 'page-237', name: 'Page 237', district: 'Bastos', city: YAOUNDE },
  {
    slug: 'les-bouquins-d-essos',
    name: 'Les Bouquins d’Essos',
    district: 'Essos',
    city: YAOUNDE,
  },
  {
    slug: 'kiosque-mokolo',
    name: 'Kiosque Mokolo',
    district: 'Mokolo',
    city: YAOUNDE,
  },
  { slug: 'feuillets', name: 'Feuillets', district: 'Mvog-Ada', city: YAOUNDE },
  {
    slug: 'la-petite-bibliotheque',
    name: 'La Petite Bibliothèque',
    district: 'Biyem-Assi',
    city: YAOUNDE,
  },
  {
    slug: 'le-comptoir-d-akwa',
    name: 'Le Comptoir d’Akwa',
    district: 'Akwa',
    city: DOUALA,
  },
  {
    slug: 'rive-du-wouri',
    name: 'Rive du Wouri',
    district: 'Bonanjo',
    city: DOUALA,
  },
  { slug: 'l-escale', name: 'L’Escale', district: 'Bonapriso', city: DOUALA },
] as const;
type StoreSlug = (typeof STORES)[number]['slug'];
/** The slugs of the seed's ownerless shops, for tests that check the seed and nothing else. */
export const SEED_STORE_SLUGS: readonly StoreSlug[] = STORES.map((s) => s.slug);

const { NEW, LIKE_NEW, VERY_GOOD, GOOD, ACCEPTABLE } = BookCondition;
type Copy = [
  store: StoreSlug,
  priceXaf: number,
  condition: BookCondition,
  quantity: number,
  /** Which of the work's `editions` this copy is (story 04-01); the first when left out. */
  edition?: number,
];

/** One edition of a work (story 04-01): an ISBN (hyphens allowed here, stored as its 13 digits), publisher, year, format, pages. */
type SeedEdition = {
  isbn?: string;
  publisher?: string;
  publishedYear?: number;
  format?: BookFormat;
  pages?: number;
};
/** The reference details of board Livre, where the boards give them; nothing invented for the others. */
type Details = Omit<SeedEdition, 'isbn'> & { summary?: string };
type SeedBook = {
  slug: string;
  title: string;
  author: string;
  isbn?: string;
  rayon?: Rayon;
  language?: string;
  details?: Details;
  /** A work with several editions; otherwise its one edition is `isbn` and `details`. */
  editions?: SeedEdition[];
  copies: Copy[];
};

const BOOKS: SeedBook[] = [
  // Kept as in epic 01: one copy, at Page 237 (books.e2e-spec.ts reads it). Its details are board Livre's.
  {
    slug: 'les-impatientes',
    title: 'Les Impatientes',
    author: 'Djaïli Amadou Amal',
    details: {
      publisher: 'Emmanuelle Collas',
      publishedYear: 2020,
      format: BookFormat.BROCHE,
      summary:
        'Ramla, Hindou et Safira : trois femmes du Sahel, trois destins liés par le mariage forcé et la polygamie. Une seule consigne leur est répétée, comme une loi : munyal, la patience. Prix Goncourt des lycéens 2020.',
    },
    copies: [['page-237', 7500, NEW, 3]],
  },
  {
    slug: 'une-vie-de-boy',
    title: 'Une vie de boy',
    author: 'Ferdinand Oyono',
    copies: [
      ['kiosque-mokolo', 3000, GOOD, 2],
      ['feuillets', 2000, ACCEPTABLE, 1],
      ['page-237', 4500, NEW, 4],
      ['l-escale', 2500, GOOD, 0],
    ],
  },
  {
    slug: 'le-vieux-negre-et-la-medaille',
    title: 'Le Vieux Nègre et la médaille',
    author: 'Ferdinand Oyono',
    isbn: '978-2-490155-00-0',
    copies: [
      ['page-237', 4500, NEW, 2],
      ['les-bouquins-d-essos', 1500, ACCEPTABLE, 1],
      ['feuillets', 3500, GOOD, 1],
    ],
  },
  {
    slug: 'chemin-d-europe',
    title: 'Chemin d’Europe',
    author: 'Ferdinand Oyono',
    copies: [
      ['les-bouquins-d-essos', 2800, GOOD, 1],
      ['feuillets', 2600, ACCEPTABLE, 0],
    ],
  },
  {
    slug: 'une-vie-de-boy-edition-scolaire',
    title: 'Une vie de boy — édition scolaire',
    author: 'Ferdinand Oyono',
    rayon: Rayon.SCOLAIRE,
    copies: [['la-petite-bibliotheque', 3500, NEW, 6]],
  },
  {
    slug: 'le-pandemonium',
    title: 'Le Pandémonium',
    author: 'Ferdinand Oyono',
    copies: [['le-comptoir-d-akwa', 6000, NEW, 1]],
  },
  {
    slug: 'oyono-une-lecture',
    title: 'Oyono, une lecture',
    author: 'Collectif',
    rayon: Rayon.ESSAIS,
    copies: [['page-237', 7000, NEW, 2]],
  },
  {
    slug: 'ville-cruelle',
    title: 'Ville cruelle',
    author: 'Eza Boto',
    // The work with two editions (story 04-01): each copy's page names its edition.
    editions: [
      {
        publisher: 'Présence Africaine',
        format: BookFormat.POCHE,
        publishedYear: 1971,
      },
      {
        publisher: 'Éditions Africaines',
        format: BookFormat.BROCHE,
        publishedYear: 1954,
      },
    ],
    copies: [
      ['rive-du-wouri', 3500, NEW, 2, 0],
      ['les-bouquins-d-essos', 2500, LIKE_NEW, 1, 1],
    ],
  },
  {
    slug: 'mission-terminee',
    title: 'Mission terminée',
    author: 'Mongo Beti',
    copies: [['kiosque-mokolo', 2500, GOOD, 1]],
  },
  {
    slug: 'le-pauvre-christ-de-bomba',
    title: 'Le Pauvre Christ de Bomba',
    author: 'Mongo Beti',
    copies: [
      ['page-237', 6500, NEW, 2],
      ['l-escale', 3000, GOOD, 1],
    ],
  },
  // Sold out everywhere: never a search result.
  {
    slug: 'perpetue',
    title: 'Perpétue et l’habitude du malheur',
    author: 'Mongo Beti',
    copies: [['kiosque-mokolo', 2800, GOOD, 0]],
  },
  {
    slug: 'munyal',
    title: 'Munyal, les larmes de la patience',
    author: 'Djaïli Amadou Amal',
    copies: [
      ['page-237', 6000, NEW, 3],
      ['rive-du-wouri', 4000, LIKE_NEW, 1],
    ],
  },
  {
    slug: 'walaande',
    title: 'Walaande, l’art de partager un mari',
    author: 'Djaïli Amadou Amal',
    copies: [['le-comptoir-d-akwa', 5500, NEW, 2]],
  },
  {
    slug: 'coeur-du-sahel',
    title: 'Cœur du Sahel',
    author: 'Djaïli Amadou Amal',
    copies: [
      ['page-237', 9000, NEW, 5],
      ['l-escale', 8500, NEW, 2],
    ],
  },
  {
    slug: 'tu-t-appelleras-tanga',
    title: 'Tu t’appelleras Tanga',
    author: 'Calixthe Beyala',
    copies: [['la-petite-bibliotheque', 4000, LIKE_NEW, 1]],
  },
  {
    slug: 'trois-pretendants-un-mari',
    title: 'Trois prétendants… un mari',
    author: 'Guillaume Oyônô Mbia',
    copies: [
      ['la-petite-bibliotheque', 2500, GOOD, 3],
      ['kiosque-mokolo', 1800, ACCEPTABLE, 1],
    ],
  },
  {
    slug: 'sous-la-cendre-le-feu',
    title: 'Sous la cendre le feu',
    author: 'Évelyne Mpoudi Ngolle',
    copies: [['feuillets', 3200, GOOD, 1]],
  },
  {
    slug: 'l-enfant-noir',
    title: 'L’Enfant noir',
    author: 'Camara Laye',
    copies: [
      ['rive-du-wouri', 3000, GOOD, 2],
      ['la-petite-bibliotheque', 3800, NEW, 4],
    ],
  },
  {
    slug: 'une-si-longue-lettre',
    title: 'Une si longue lettre',
    author: 'Mariama Bâ',
    copies: [
      ['les-bouquins-d-essos', 2200, GOOD, 1],
      ['page-237', 4800, NEW, 2],
    ],
  },
  {
    slug: 'le-ventre-de-l-atlantique',
    title: 'Le Ventre de l’Atlantique',
    author: 'Fatou Diome',
    copies: [['le-comptoir-d-akwa', 7500, NEW, 1]],
  },
  {
    slug: 'petit-pays',
    title: 'Petit Pays',
    author: 'Gaël Faye',
    copies: [
      ['l-escale', 8000, NEW, 3],
      ['rive-du-wouri', 5000, LIKE_NEW, 0],
    ],
  },
  {
    slug: 'temps-de-chien',
    title: 'Temps de chien',
    author: 'Patrice Nganang',
    copies: [['feuillets', 4200, LIKE_NEW, 1]],
  },
  // One book per remaining rayon, an English novel (the language filter), and the very good condition.
  {
    slug: 'mathematiques-tle-c',
    title: 'Mathématiques Tle C',
    author: 'Collection Ciam',
    rayon: Rayon.SCOLAIRE,
    copies: [
      ['la-petite-bibliotheque', 6500, NEW, 4],
      ['kiosque-mokolo', 3500, VERY_GOOD, 1],
    ],
  },
  {
    slug: 'kirikou-et-la-sorciere',
    title: 'Kirikou et la sorcière',
    author: 'Michel Ocelot',
    rayon: Rayon.JEUNESSE,
    copies: [['page-237', 4000, NEW, 2]],
  },
  {
    slug: 'pere-riche-pere-pauvre',
    title: 'Père riche, père pauvre',
    author: 'Robert Kiyosaki',
    rayon: Rayon.BUSINESS,
    copies: [
      ['le-comptoir-d-akwa', 7000, NEW, 2],
      ['feuillets', 3500, GOOD, 1],
    ],
  },
  {
    slug: 'aya-de-yopougon',
    title: 'Aya de Yopougon',
    author: 'Marguerite Abouet',
    rayon: Rayon.BD_MANGAS,
    copies: [['rive-du-wouri', 5500, VERY_GOOD, 1]],
  },
  {
    slug: 'la-bible-de-jerusalem',
    title: 'La Bible de Jérusalem',
    author: 'Collectif',
    rayon: Rayon.RELIGION,
    copies: [['kiosque-mokolo', 9000, NEW, 2]],
  },
  {
    slug: 'things-fall-apart',
    title: 'Things Fall Apart',
    author: 'Chinua Achebe',
    language: 'en',
    copies: [
      ['l-escale', 6000, NEW, 2],
      ['les-bouquins-d-essos', 3000, VERY_GOOD, 1],
    ],
  },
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
  'le-vieux-negre-et-la-medaille|les-bouquins-d-essos|ACCEPTABLE':
    'paperback-stack-on-wood',
  'mission-terminee|kiosque-mokolo|GOOD': 'old-books-tape-measure',
  'munyal|rive-du-wouri|LIKE_NEW': 'paperback-stack-on-wood',
  'sous-la-cendre-le-feu|feuillets|GOOD': 'open-old-book-on-desk',
  'temps-de-chien|feuillets|LIKE_NEW': 'open-book-apples',
  'trois-pretendants-un-mari|kiosque-mokolo|ACCEPTABLE': 'used-book-and-coffee',
  'trois-pretendants-un-mari|la-petite-bibliotheque|GOOD': 'open-book-apples',
  'tu-t-appelleras-tanga|la-petite-bibliotheque|LIKE_NEW':
    'open-old-book-on-desk',
  'une-si-longue-lettre|les-bouquins-d-essos|GOOD': 'old-books-tape-measure',
  'une-vie-de-boy|feuillets|ACCEPTABLE': 'open-old-book-on-desk',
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
 * node-postgres let override the URL's host, is refused outright. The host named by
 * `PRODUCTION_DB_HOST` is never seeded, whatever flag is set (story 13-01), in its direct or
 * pooled spelling (review round 1); and a remote database is seeded only when
 * `PRODUCTION_DB_HOST` is set, so a machine that cannot tell production apart never reaches out
 * (an unset NODE_ENV no longer slips through on SEED_ALLOW=1 alone).
 */
export function seedRefusal(
  connectionString: string,
  env: NodeJS.ProcessEnv,
): string | null {
  if (env.NODE_ENV === 'production' && env.SEED_ALLOW_PRODUCTION !== '1')
    return 'NODE_ENV is production (SEED_ALLOW_PRODUCTION=1 to seed it anyway)';
  try {
    new URL(connectionString);
  } catch {
    return 'DATABASE_URL is not a URL';
  }
  const host = connectionHost(connectionString);
  if (!host) return 'DATABASE_URL sets the host through ?host= or ?hostaddr=';
  const productionHost = productionDatabaseHost(env.PRODUCTION_DB_HOST);
  if (productionHost === null) return MALFORMED_PRODUCTION_DB_HOST;
  if (productionHost && sameDatabaseEndpoint(host, productionHost))
    return `database host ${host} is the production database (PRODUCTION_DB_HOST): never seeded`;
  if (['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)) return null;
  if (env.SEED_ALLOW !== '1')
    return `database host ${host} is not local (SEED_ALLOW=1 to seed it anyway)`;
  return productionHost
    ? null
    : `database host ${host} is remote and PRODUCTION_DB_HOST is unset: set it so the seed can tell production apart`;
}

type SeedShop = { slug: string; name: string; district: string; city: City };
type StoreWrites = Pick<
  PrismaClient['store'],
  'findUnique' | 'update' | 'create'
>;

/**
 * Every book the seed writes, as `main()` writes it: its slug, its editions, its copies and the
 * work row (story 12-06: the summary's language). `main()` iterates this list, so the seed guard
 * test reads exactly what the seed writes.
 */
export function seedWorks() {
  return BOOKS.map(
    ({
      slug,
      title,
      author,
      isbn,
      rayon = Rayon.ROMANS,
      language = 'fr',
      details: { summary, ...edition } = {},
      editions = [{ ...edition, isbn }],
      copies,
    }) => ({
      slug,
      editions,
      copies,
      work: seedWork({ title, author, rayon, language, summary }),
    }),
  );
}

/** A seeded work: its summary is written in French (story 12-06); no summary, no language. */
export function seedWork<W extends { summary?: string }>(work: W) {
  return { ...work, summaryLang: work.summary ? ('fr' as const) : null };
}

/**
 * One dev shop, by slug: created, or brought back to the seed's values when it is still a seed
 * shop (no owner). A slug held by a real application or shop (it has an owner) is left as it
 * is: the seed answers null and warns, so it never rewrites an applicant's shop nor marks it
 * APPROVED without a review (CHECK `Store_owned_approved_reviewed` would abort the seed).
 */
export async function seedShop(
  store: StoreWrites,
  { slug, ...values }: SeedShop,
  warn: (message: string) => void = console.warn,
): Promise<string | null> {
  // Dev shops have no owner and are public (story 03-01): a real shop is approved by an admin.
  // Its texts are written in French (story 12-06): an English reader gets them translated.
  const shop = { ...values, status: 'APPROVED' as const, textLang: 'fr' as const };
  const existing = await store.findUnique({
    where: { slug },
    select: { id: true, ownerId: true },
  });
  if (!existing)
    return (
      await store.create({ data: { slug, ...shop }, select: { id: true } })
    ).id;
  if (existing.ownerId !== null) {
    warn(
      `Seed: the shop « ${slug} » belongs to an account, left as it is (and its copies are not seeded).`,
    );
    return null;
  }
  await store.update({ where: { id: existing.id }, data: shop });
  return existing.id;
}

/**
 * The work's editions, in order: the seed's i-th edition updates the work's i-th existing one
 * (oldest first) or creates it, so a second run changes nothing. An edition the seed gives no
 * ISBN keeps the one it already has. Answers their ids, in the seed's order.
 */
async function seedEditions(
  prisma: PrismaClient,
  bookId: string,
  editions: SeedEdition[],
): Promise<string[]> {
  const existing = await prisma.bookEdition.findMany({
    where: { bookId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true },
  });
  const ids: string[] = [];
  for (const [index, { isbn, ...rest }] of editions.entries()) {
    const reference = {
      ...rest,
      ...(isbn === undefined ? {} : { isbn: isbn.replace(/[^0-9]/g, '') }),
    };
    const found = existing[index];
    if (found)
      await prisma.bookEdition.update({
        where: { id: found.id },
        data: reference,
      });
    ids.push(
      found?.id ??
        (
          await prisma.bookEdition.create({
            data: { bookId, ...reference },
            select: { id: true },
          })
        ).id,
    );
  }
  return ids;
}

/**
 * The seed copy's stock history (story 05-01): an opening balance the first time it holds stock,
 * then, when a re-seed changes its quantity, a « Erreur de comptage » correction, so the history
 * always ends at the quantity (as `inventory` keeps it). Where the history ends is the sum of its
 * deltas (review P3-6: two movements written in one millisecond have no order by `createdAt`).
 * No author: the seed is no seller.
 */
async function seedStockHistory(
  prisma: PrismaClient,
  listing: { id: string; storeId: string; quantity: number },
  previous: number,
): Promise<void> {
  const history = await prisma.stockMovement.aggregate({ where: { listingId: listing.id }, _sum: { delta: true }, _count: { _all: true } });
  let was = history._count._all > 0 ? (history._sum.delta ?? 0) : 0;
  if (history._count._all === 0) {
    // Its first stock: what it held before this run (a copy seeded before epic 05), else what it holds now.
    const opening = previous > 0 ? previous : listing.quantity;
    if (opening === 0) return;
    await prisma.stockMovement.create({
      data: { listingId: listing.id, storeId: listing.storeId, type: 'OPENING_BALANCE', delta: opening, quantityAfter: opening },
    });
    was = opening;
  }
  if (listing.quantity !== was)
    await prisma.stockMovement.create({
      data: {
        listingId: listing.id,
        storeId: listing.storeId,
        type: 'MANUAL_ADJUSTMENT',
        reason: 'COUNT_ERROR',
        delta: listing.quantity - was,
        quantityAfter: listing.quantity,
      },
    });
}

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is missing');
  const refusal = seedRefusal(connectionString, process.env);
  if (refusal) throw new Error(`Seed refused: ${refusal}`);
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });
  try {
    const storeIds = new Map<string, string>();
    for (const entry of STORES) {
      const id = await seedShop(prisma.store, entry);
      if (id) storeIds.set(entry.slug, id);
    }
    let usedCopies = 0;
    for (const { slug, editions, copies: listings, work } of seedWorks()) {
      const book = await prisma.book.upsert({
        where: { slug },
        update: work,
        create: { slug, ...work },
      });
      const editionIds = await seedEditions(prisma, book.id, editions);
      for (const [
        storeSlug,
        priceXaf,
        condition,
        quantity,
        edition = 0,
      ] of listings) {
        const storeId = storeIds.get(storeSlug);
        // A slug an account holds: the seed adds no copy to that shop.
        if (!storeId) continue;
        const editionId = editionIds[edition]!;
        const photoUrl =
          condition === NEW
            ? null
            : seedPhotoUrl(
                PHOTO_OF[`${slug}|${storeSlug}|${condition}`] ??
                  SEED_PHOTOS[usedCopies++ % SEED_PHOTOS.length]!,
              );
        const existing = await prisma.listing.findFirst({
          where: { bookId: book.id, storeId, condition },
        });
        const listing = existing
          ? await prisma.listing.update({
              where: { id: existing.id },
              data: { editionId, priceXaf, quantity, photoUrl },
            })
          : await prisma.listing.create({
              data: {
                bookId: book.id,
                editionId,
                storeId,
                priceXaf,
                condition,
                quantity,
                photoUrl,
              },
            });
        await seedStockHistory(prisma, listing, existing?.quantity ?? 0);
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

// Run only as a script (`prisma db seed`), not when a test imports seedRefusal.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
