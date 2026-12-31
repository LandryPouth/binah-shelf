import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PasswordHasher } from '@nestjs/authentication';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  BookCondition,
  type DeliveryDelay,
  type OrderStatus,
  PrismaClient,
  type Rayon,
  type StoreActivityType,
  type StoreSpeciality,
} from '../src/generated/prisma/client.js';
import { TERMS_VERSION } from '../src/identity/terms.js';
import { editionLabel } from '../src/catalog/catalog-copies.service.js';
import { CloudinaryAssetStore } from '../src/common/images/cloudinary-client.js';
import { ImageHost } from '../src/common/images/image-host.js';
import { readImagesConfig } from '../src/common/images/images.config.js';
import {
  hashRecoveryCode,
  readSecondFactorKey,
  RECOVERY_ALPHABET,
  RECOVERY_CODE_COUNT,
  RECOVERY_CODE_LENGTH,
  sealSecret,
} from '../src/identity/second-factor/second-factor-secrets.js';
import { base32Encode } from '../src/identity/second-factor/totp.js';
import { OpenLibraryCovers } from '../src/listings/covers/open-library-covers.js';
import { slotLabel, zoneLabel } from '../src/orders/handover-choice.js';
import { BUYER_SHARE_BPS_DEFAULT, commissionRateBps, providerFeeBps, serviceFees } from '../src/pricing/public/index.js';
import { orderRef } from '../src/orders/order-ref.js';
import { seedRefusal } from './seed.js';

/**
 * Demo seed for a developer's local database (`pnpm --filter @binah/api seed:demo`): demo accounts
 * of every role, four approved shops in Yaoundé owned by demo sellers, three shop applications
 * waiting for the admin, about 200 business and entrepreneurship books read from Open Library
 * (`seed-demo/books.json`, built by `seed-demo/fetch-books.ts`) with their copies, and readers with
 * a shelf, a cart, requests and orders in every state. `--covers` then copies the books' covers
 * from Open Library to Cloudinary, as the app does (slow: Open Library allows 100 a 5 minutes).
 *
 * Idempotent: every row is found by a natural key (email, slug, ISBN, an order's idempotency key)
 * and created only when missing; a second run adds nothing. The demo password and the admin's
 * second factor are set again on each run. Refused on anything but a local, non-test database.
 */

/**
 * The demo accounts' password, from `DEMO_SEED_PASSWORD` (kept out of the repository: the
 * team's copy is in the local credentials file). Required for every run but `--covers`.
 */
export function demoPassword(env: Record<string, string | undefined>): string {
  const value = env.DEMO_SEED_PASSWORD?.trim();
  if (!value || value.length < 8)
    throw new Error(
      'DEMO_SEED_PASSWORD is missing (8 characters at least): the demo accounts need a password',
    );
  return value;
}
/** The demo admin's authenticator secret, the same on every run (dev only). */
export const DEMO_TOTP_SECRET = createHash('sha1')
  .update('binah-demo-admin-totp')
  .digest();
/** The demo admin's recovery codes, set again (unused) on every run. */
export const DEMO_RECOVERY_CODES = Array.from(
  { length: RECOVERY_CODE_COUNT },
  (_, i) =>
    [
      ...createHash('sha256')
        .update(`binah-demo-recovery-${i}`)
        .digest()
        .subarray(0, RECOVERY_CODE_LENGTH),
    ]
      .map((byte) => RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length])
      .join(''),
);

const here = dirname(fileURLToPath(import.meta.url));
type DemoBook = {
  slug: string;
  title: string;
  author: string;
  language: 'en' | 'fr';
  rayon: Rayon;
  isbn: string;
  publisher: string | null;
  publishedYear: number | null;
};

/** The guard: seedRefusal's (local host, never production), and never a test database. */
export function demoSeedRefusal(
  connectionString: string,
  env: NodeJS.ProcessEnv,
): string | null {
  const refusal = seedRefusal(connectionString, env);
  if (refusal) return refusal;
  const name = decodeURIComponent(new URL(connectionString).pathname.slice(1));
  if (name !== 'binah' && /(_test|_e2e)$|test/i.test(name))
    return `database ${name} is a test database`;
  return null;
}

// ---------------------------------------------------------------- deterministic helpers

const digest = (key: string) => createHash('sha256').update(key).digest();
/** A stable UUID for a key (an order's idempotency key). */
const uuidOf = (key: string) => {
  const h = digest(key).toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
/** A stable number in [0, 1) for a key. */
const rand = (key: string) => digest(key).readUInt32BE(0) / 2 ** 32;
const pick = <T>(key: string, items: readonly T[]): T =>
  items[Math.floor(rand(key) * items.length)]!;
const roundTo500 = (xaf: number) => Math.max(500, Math.round(xaf / 500) * 500);
const DAY = 86_400_000;
const HOUR = 3_600_000;

// ---------------------------------------------------------------- accounts

type DemoUser = {
  key: string;
  email: string;
  name: string;
  role: 'READER' | 'SELLER' | 'ADMIN';
  locale: 'fr' | 'en';
};
export const DEMO_USERS: DemoUser[] = [
  {
    key: 'admin',
    email: 'admin@demo.binah.test',
    name: 'Admin Démo',
    role: 'ADMIN',
    locale: 'fr',
  },
  {
    key: 'seller-bastos',
    email: 'vendeur.bastos@demo.binah.test',
    name: 'Patrick Démo',
    role: 'SELLER',
    locale: 'fr',
  },
  {
    key: 'seller-ngoa',
    email: 'vendeuse.ngoa@demo.binah.test',
    name: 'Sandrine Démo',
    role: 'SELLER',
    locale: 'fr',
  },
  {
    key: 'seller-mimboman',
    email: 'vendeur.mimboman@demo.binah.test',
    name: 'Hervé Démo',
    role: 'SELLER',
    locale: 'fr',
  },
  {
    key: 'seller-mendong',
    email: 'vendeuse.mendong@demo.binah.test',
    name: 'Clarisse Démo',
    role: 'SELLER',
    locale: 'fr',
  },
  {
    key: 'reader',
    email: 'lectrice@demo.binah.test',
    name: 'Nadège Démo',
    role: 'READER',
    locale: 'fr',
  },
  {
    key: 'reader-en',
    email: 'reader.en@demo.binah.test',
    name: 'Kevin Demo',
    role: 'READER',
    locale: 'en',
  },
  {
    key: 'reader-2',
    email: 'lectrice2@demo.binah.test',
    name: 'Mireille Démo',
    role: 'READER',
    locale: 'fr',
  },
  {
    key: 'reader-3',
    email: 'lecteur3@demo.binah.test',
    name: 'Junior Démo',
    role: 'READER',
    locale: 'fr',
  },
  {
    key: 'applicant-odza',
    email: 'candidat.odza@demo.binah.test',
    name: 'Thierry Démo',
    role: 'READER',
    locale: 'fr',
  },
  {
    key: 'applicant-emana',
    email: 'candidate.emana@demo.binah.test',
    name: 'Brigitte Démo',
    role: 'READER',
    locale: 'fr',
  },
  {
    key: 'applicant-obili',
    email: 'candidat.obili@demo.binah.test',
    name: 'Serge Démo',
    role: 'READER',
    locale: 'fr',
  },
];

/** Demo numbers: +237 600 00 0x xx, a range no Cameroonian operator hands out. */
const demoPhone = (n: number) => `+237600000${String(n).padStart(3, '0')}`;

// ---------------------------------------------------------------- shops

type Zone = {
  districts: string[];
  restOfCity?: true;
  delay: DeliveryDelay;
  feeXaf: number;
};
type DemoShop = {
  slug: string;
  name: string;
  district: string;
  owner: string;
  status: 'APPROVED' | 'PENDING';
  tagline: string;
  address: string;
  about?: string;
  hours?: string;
  specialities: StoreSpeciality[];
  activityType: StoreActivityType;
  phone: string;
  zones?: Zone[];
  /** Pickup days: Monday 1 … Saturday 6, minutes from midnight. */
  pickup?: [weekday: number, opensAt: number, closesAt: number][];
};

const WEEK = (opens: number, closes: number, days = [1, 2, 3, 4, 5, 6]) =>
  days.map((d) => [d, opens, closes] as [number, number, number]);
export const DEMO_SHOPS: DemoShop[] = [
  {
    slug: 'le-comptoir-de-l-entrepreneur',
    name: 'Le Comptoir de l’Entrepreneur',
    district: 'Bastos',
    owner: 'seller-bastos',
    status: 'APPROVED',
    tagline: 'Business, management et entrepreneuriat, neufs et d’occasion',
    address: 'Bastos, près du rond-point, immeuble à la façade bleue',
    about:
      'Boutique de démonstration : livres de business et de développement personnel, en français et en anglais. Conseils de lecture pour créateurs d’entreprise.',
    hours: 'Lun–sam 8 h 30 – 18 h 30',
    specialities: ['NEUF', 'OCCASION', 'ANGLAIS', 'UNIVERSITAIRE'],
    activityType: 'SHOP_WITH_PREMISES',
    phone: demoPhone(101),
    zones: [
      {
        districts: ['Bastos', 'Nlongkak', 'Etoa-Meki'],
        delay: 'SAME_DAY',
        feeXaf: 500,
      },
      {
        districts: ['Omnisport', 'Tsinga', 'Elig-Essono', 'Mvog-Ada'],
        delay: 'NEXT_DAY',
        feeXaf: 1000,
      },
      { districts: [], restOfCity: true, delay: 'WITHIN_48H', feeXaf: 2000 },
    ],
    pickup: WEEK(510, 1110),
  },
  {
    slug: 'kiosque-ngoa-ekelle',
    name: 'Kiosque Ngoa-Ekellé',
    district: 'Ngoa-Ekellé',
    owner: 'seller-ngoa',
    status: 'APPROVED',
    tagline: 'Livres d’occasion pour étudiants en gestion et en économie',
    address: 'Ngoa-Ekellé, en face de l’entrée de l’université',
    hours: 'Lun–ven 9 h – 17 h, sam 9 h – 13 h',
    specialities: ['OCCASION', 'UNIVERSITAIRE'],
    activityType: 'MARKET_STAND',
    phone: demoPhone(102),
    zones: [
      {
        districts: ['Ngoa-Ekellé', 'Melen', 'Obili'],
        delay: 'SAME_DAY',
        feeXaf: 500,
      },
      {
        districts: ['Mvog-Mbi', 'Nsimeyong', 'Biyem-Assi'],
        delay: 'NEXT_DAY',
        feeXaf: 1000,
      },
    ],
    pickup: [...WEEK(540, 1020, [1, 2, 3, 4, 5]), [6, 540, 780]],
  },
  {
    slug: 'l-atelier-du-livre-mimboman',
    name: 'L’Atelier du Livre',
    district: 'Mimboman',
    owner: 'seller-mimboman',
    status: 'APPROVED',
    tagline: 'Les classiques du business à petit prix',
    address: 'Mimboman, carrefour Mimboman, à côté de la pharmacie',
    specialities: ['NEUF', 'OCCASION'],
    activityType: 'SHOP_WITH_PREMISES',
    phone: demoPhone(103),
    zones: [
      {
        districts: ['Mimboman', 'Essos', 'Ekounou'],
        delay: 'NEXT_DAY',
        feeXaf: 700,
      },
      {
        districts: [],
        restOfCity: true,
        delay: 'THREE_TO_FOUR_DAYS',
        feeXaf: 1500,
      },
    ],
    pickup: WEEK(480, 1080),
  },
  {
    slug: 'le-rayon-business-mendong',
    name: 'Le Rayon Business',
    district: 'Mendong',
    owner: 'seller-mendong',
    status: 'APPROVED',
    tagline: 'Livres neufs pour entrepreneurs, en français et en anglais',
    address: 'Mendong, montée Mendong, deuxième étage au-dessus du supermarché',
    about:
      'Boutique de démonstration. Nous livrons dans l’ouest de Yaoundé et gardons vos commandes jusqu’au samedi.',
    specialities: ['NEUF', 'ANGLAIS'],
    activityType: 'SHOP_WITH_PREMISES',
    phone: demoPhone(104),
    zones: [
      {
        districts: ['Mendong', 'Biyem-Assi', 'Simbock'],
        delay: 'SAME_DAY',
        feeXaf: 500,
      },
      {
        districts: ['Nsimeyong', 'Mvog-Mbi', 'Efoulan'],
        delay: 'NEXT_DAY',
        feeXaf: 1000,
      },
      { districts: [], restOfCity: true, delay: 'WITHIN_48H', feeXaf: 2500 },
    ],
    pickup: WEEK(540, 1140),
  },
  {
    slug: 'librairie-odza-lecture',
    name: 'Odza Lecture',
    district: 'Odza',
    owner: 'applicant-odza',
    status: 'PENDING',
    tagline: 'Livres scolaires et d’occasion pour tout le quartier',
    address: 'Odza, borne fontaine, rue de l’école publique',
    specialities: ['SCOLAIRE', 'OCCASION'],
    activityType: 'SHOP_WITH_PREMISES',
    phone: demoPhone(201),
  },
  {
    slug: 'bouquiniste-d-emana',
    name: 'Le Bouquiniste d’Emana',
    district: 'Emana',
    owner: 'applicant-emana',
    status: 'PENDING',
    tagline: 'Romans africains et livres de gestion d’occasion',
    address: 'Emana, marché d’Emana, allée des tissus',
    specialities: ['LITTERATURE_AFRICAINE', 'OCCASION'],
    activityType: 'MARKET_STAND',
    phone: demoPhone(202),
  },
  {
    slug: 'le-coin-des-etudiants-obili',
    name: 'Le Coin des Étudiants',
    district: 'Obili',
    owner: 'applicant-obili',
    status: 'PENDING',
    tagline: 'Manuels universitaires neufs et d’occasion',
    address: 'Obili, chapelle Obili, à côté du photocopieur',
    specialities: ['UNIVERSITAIRE', 'NEUF', 'OCCASION'],
    activityType: 'SHOP_WITH_PREMISES',
    phone: demoPhone(203),
  },
];
const SELLING_SHOPS = DEMO_SHOPS.filter((s) => s.status === 'APPROVED');

// ---------------------------------------------------------------- copies

const USED: BookCondition[] = ['LIKE_NEW', 'VERY_GOOD', 'GOOD', 'ACCEPTABLE'];
const USED_SHARE: Record<BookCondition, number> = {
  NEW: 1,
  LIKE_NEW: 0.7,
  VERY_GOOD: 0.6,
  GOOD: 0.5,
  ACCEPTABLE: 0.35,
};
const PHOTOS = [
  'used-book-and-coffee',
  'old-books-tape-measure',
  'paperback-stack-on-wood',
  'open-old-book-on-desk',
  'spines-stack-by-window',
  'open-book-apples',
];
const USED_NOTES = [
  'Couverture un peu frottée, intérieur propre.',
  'Quelques passages soulignés au crayon.',
  'Coins légèrement cornés, aucune page manquante.',
  'Très bon état, lu une seule fois.',
  'Nom de l’ancien propriétaire sur la page de garde.',
];

type PlannedCopy = {
  shop: DemoShop;
  condition: BookCondition;
  priceXaf: number;
  quantity: number;
  status: 'PUBLISHED' | 'WITHDRAWN';
  daysAgo: number;
  photo: string | null;
  note: string | null;
};

/** The copies of a book: one to three demo shops, new or used, a price in FCFA, a stock. */
export function plannedCopies(book: DemoBook): PlannedCopy[] {
  const count = 1 + Math.floor(rand(`${book.slug}:count`) * 3);
  const start = Math.floor(rand(`${book.slug}:start`) * SELLING_SHOPS.length);
  const newPrice =
    book.language === 'en'
      ? 8000 + rand(`${book.slug}:price`) * 12000
      : 6000 + rand(`${book.slug}:price`) * 10000;
  return Array.from({ length: count }, (_, i) => {
    const shop = SELLING_SHOPS[(start + i) % SELLING_SHOPS.length]!;
    const key = `${book.slug}:${shop.slug}`;
    // The student kiosk sells only used copies; the others mostly new.
    const used =
      shop.slug === 'kiosque-ngoa-ekelle' || rand(`${key}:used`) < 0.35;
    const condition = used ? pick(`${key}:condition`, USED) : BookCondition.NEW;
    const stockRoll = rand(`${key}:stock`);
    const quantity =
      stockRoll < 0.08
        ? 0
        : used
          ? 1 + Math.floor(stockRoll * 2)
          : 1 + Math.floor(stockRoll * 6);
    return {
      shop,
      condition,
      priceXaf: roundTo500(newPrice * USED_SHARE[condition]),
      quantity,
      status: rand(`${key}:withdrawn`) < 0.03 ? 'WITHDRAWN' : 'PUBLISHED',
      daysAgo: Math.floor(rand(`${key}:age`) * 60),
      photo:
        used && rand(`${key}:photo`) < 0.5
          ? pick(`${key}:which-photo`, PHOTOS)
          : null,
      note:
        used && rand(`${key}:note`) < 0.6
          ? pick(`${key}:which-note`, USED_NOTES)
          : null,
    };
  });
}

// ---------------------------------------------------------------- orders

type DemoOrder = {
  key: string;
  buyer: string;
  shop: string;
  status: OrderStatus;
  /** Book slugs (one copy each), from books this shop sells. */
  books: number;
  mode: 'SELLER_DELIVERY' | 'CUSTOMER_PICKUP';
  hoursAgo: number;
};
export const DEMO_ORDERS: DemoOrder[] = [
  {
    key: 'paid-1',
    buyer: 'reader',
    shop: 'le-comptoir-de-l-entrepreneur',
    status: 'PAID',
    books: 2,
    mode: 'SELLER_DELIVERY',
    hoursAgo: 0.5,
  },
  {
    key: 'accepted-1',
    buyer: 'reader',
    shop: 'kiosque-ngoa-ekelle',
    status: 'ACCEPTED',
    books: 1,
    mode: 'CUSTOMER_PICKUP',
    hoursAgo: 20,
  },
  {
    key: 'ready-1',
    buyer: 'reader',
    shop: 'le-rayon-business-mendong',
    status: 'READY_FOR_HANDOVER',
    books: 2,
    mode: 'SELLER_DELIVERY',
    hoursAgo: 30,
  },
  {
    key: 'handed-1',
    buyer: 'reader',
    shop: 'le-comptoir-de-l-entrepreneur',
    status: 'HANDED_OVER',
    books: 1,
    mode: 'SELLER_DELIVERY',
    hoursAgo: 24 * 9,
  },
  {
    key: 'cancelled-1',
    buyer: 'reader',
    shop: 'l-atelier-du-livre-mimboman',
    status: 'CANCELLED',
    books: 1,
    mode: 'SELLER_DELIVERY',
    hoursAgo: 24 * 4,
  },
  {
    key: 'expired-1',
    buyer: 'reader',
    shop: 'le-rayon-business-mendong',
    status: 'PAYMENT_EXPIRED',
    books: 1,
    mode: 'CUSTOMER_PICKUP',
    hoursAgo: 24 * 6,
  },
  {
    key: 'paid-2',
    buyer: 'reader-en',
    shop: 'le-comptoir-de-l-entrepreneur',
    status: 'PAID',
    books: 1,
    mode: 'CUSTOMER_PICKUP',
    hoursAgo: 1,
  },
  {
    key: 'accepted-2',
    buyer: 'reader-2',
    shop: 'le-comptoir-de-l-entrepreneur',
    status: 'ACCEPTED',
    books: 3,
    mode: 'SELLER_DELIVERY',
    hoursAgo: 6,
  },
  {
    key: 'ready-2',
    buyer: 'reader-3',
    shop: 'le-comptoir-de-l-entrepreneur',
    status: 'READY_FOR_HANDOVER',
    books: 1,
    mode: 'CUSTOMER_PICKUP',
    hoursAgo: 26,
  },
  {
    key: 'handed-2',
    buyer: 'reader-en',
    shop: 'le-comptoir-de-l-entrepreneur',
    status: 'HANDED_OVER',
    books: 2,
    mode: 'SELLER_DELIVERY',
    hoursAgo: 24 * 12,
  },
  {
    key: 'handed-3',
    buyer: 'reader-2',
    shop: 'le-comptoir-de-l-entrepreneur',
    status: 'HANDED_OVER',
    books: 1,
    mode: 'CUSTOMER_PICKUP',
    hoursAgo: 24 * 15,
  },
  {
    key: 'handed-4',
    buyer: 'reader-3',
    shop: 'kiosque-ngoa-ekelle',
    status: 'HANDED_OVER',
    books: 2,
    mode: 'CUSTOMER_PICKUP',
    hoursAgo: 24 * 3,
  },
  {
    key: 'handed-5',
    buyer: 'reader-2',
    shop: 'l-atelier-du-livre-mimboman',
    status: 'HANDED_OVER',
    books: 1,
    mode: 'SELLER_DELIVERY',
    hoursAgo: 24 * 20,
  },
  {
    key: 'handed-6',
    buyer: 'reader-3',
    shop: 'le-rayon-business-mendong',
    status: 'HANDED_OVER',
    books: 1,
    mode: 'SELLER_DELIVERY',
    hoursAgo: 24 * 8,
  },
  {
    key: 'paid-3',
    buyer: 'reader-3',
    shop: 'l-atelier-du-livre-mimboman',
    status: 'PAID',
    books: 1,
    mode: 'SELLER_DELIVERY',
    hoursAgo: 1.5,
  },
];

const DELAY_LABELS: Record<DeliveryDelay, string> = {
  SAME_DAY: 'Aujourd’hui',
  NEXT_DAY: 'Demain',
  WITHIN_48H: 'Sous 48 h',
  THREE_TO_FOUR_DAYS: '3 à 4 jours',
};

/** Each reader's delivery address: a district one of the shops names in its zones. */
const ADDRESSES: Record<
  string,
  { district: string; addressLine: string; landmark: string; phone: string }
> = {
  reader: {
    district: 'Nlongkak',
    addressLine: 'Rue de la démo, porte 12',
    landmark: 'Derrière la station-service',
    phone: demoPhone(301),
  },
  'reader-en': {
    district: 'Biyem-Assi',
    addressLine: 'Demo street, house 4',
    landmark: 'Near the bakery',
    phone: demoPhone(302),
  },
  'reader-2': {
    district: 'Essos',
    addressLine: 'Rue de la démo, porte 7',
    landmark: 'Face à l’école maternelle',
    phone: demoPhone(303),
  },
  'reader-3': {
    district: 'Melen',
    addressLine: 'Cité de la démo, bâtiment B',
    landmark: 'À côté du kiosque à journaux',
    phone: demoPhone(304),
  },
};

// ---------------------------------------------------------------- the seed

// Progress goes to stderr, like the base seed's warnings (prisma/seed.ts): stdout stays empty.
const log = (message: string) => console.warn(`seed:demo — ${message}`);

async function seedUsers(
  prisma: PrismaClient,
  password: string,
): Promise<Map<string, string>> {
  const hasher = new PasswordHasher();
  const ids = new Map<string, string>();
  const verifiedAt = new Date(Date.now() - 30 * DAY);
  for (const user of DEMO_USERS) {
    const existing = await prisma.user.findUnique({
      where: { email: user.email },
      select: { id: true, passwordHash: true },
    });
    const keepHash =
      existing?.passwordHash &&
      (await hasher.verify(password, existing.passwordHash));
    const passwordHash = keepHash
      ? existing.passwordHash!
      : await hasher.hash(password);
    const data = {
      name: user.name,
      role: user.role,
      locale: user.locale,
      passwordHash,
      emailVerifiedAt: verifiedAt,
      // The demo accounts have accepted the current terms (story 13-03).
      termsAcceptedAt: verifiedAt,
      termsVersion: TERMS_VERSION,
      deletedAt: null,
    };
    const row = existing
      ? await prisma.user.update({
          where: { id: existing.id },
          data,
          select: { id: true },
        })
      : await prisma.user.create({
          data: { email: user.email, ...data, createdAt: verifiedAt },
          select: { id: true },
        });
    ids.set(user.key, row.id);
  }
  // The admin's second factor (story 10-07): enrolled with the demo secret, recovery codes unused.
  const adminId = ids.get('admin')!;
  const key = readSecondFactorKey({
    ...process.env,
    NODE_ENV: process.env.NODE_ENV ?? 'development',
  });
  const sealed = sealSecret(key, DEMO_TOTP_SECRET, adminId);
  const factor = {
    secretCiphertext: Uint8Array.from(sealed.ciphertext),
    secretIv: Uint8Array.from(sealed.iv),
    confirmedAt: new Date(),
    lastUsedStep: null,
  };
  await prisma.$transaction([
    prisma.secondFactor.upsert({
      where: { userId: adminId },
      create: { userId: adminId, ...factor },
      update: factor,
    }),
    prisma.recoveryCode.deleteMany({ where: { userId: adminId } }),
    prisma.recoveryCode.createMany({
      data: DEMO_RECOVERY_CODES.map((code) => ({
        userId: adminId,
        codeHash: hashRecoveryCode(key, code),
      })),
    }),
  ]);
  log(`${DEMO_USERS.length} accounts (password and admin second factor set)`);
  return ids;
}

async function seedShops(
  prisma: PrismaClient,
  users: Map<string, string>,
): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  const adminId = users.get('admin')!;
  for (const [i, shop] of DEMO_SHOPS.entries()) {
    const ownerId = users.get(shop.owner)!;
    const existing = await prisma.store.findUnique({
      where: { slug: shop.slug },
      select: { id: true, ownerId: true },
    });
    if (existing && existing.ownerId !== ownerId) {
      console.warn(
        `seed:demo — the slug « ${shop.slug} » belongs to another shop: skipped`,
      );
      continue;
    }
    const byOwner = await prisma.store.findUnique({
      where: { ownerId },
      select: { id: true, slug: true },
    });
    if (!existing && byOwner) {
      console.warn(
        `seed:demo — ${shop.owner} already has the shop « ${byOwner.slug} »: skipped`,
      );
      continue;
    }
    const submittedAt = new Date(
      Date.now() - (shop.status === 'PENDING' ? (i + 1) * 20 * HOUR : 60 * DAY),
    );
    const id =
      existing?.id ??
      (
        await prisma.store.create({
          data: {
            slug: shop.slug,
            name: shop.name,
            district: shop.district,
            city: 'YAOUNDE',
            ownerId,
            status: shop.status,
            submittedAt,
            reviewedAt:
              shop.status === 'APPROVED'
                ? new Date(submittedAt.getTime() + DAY)
                : null,
            reviewedById: shop.status === 'APPROVED' ? adminId : null,
            tagline: shop.tagline,
            address: shop.address,
            about: shop.about ?? null,
            hours: shop.hours ?? null,
            specialities: shop.specialities,
            activityType: shop.activityType,
            phone: shop.phone,
            textLang: 'fr',
            createdAt: submittedAt,
            deliveryZones: {
              create: (shop.zones ?? []).map((zone, position) => ({
                position,
                districts: zone.districts,
                restOfCity: zone.restOfCity ?? false,
                city: 'YAOUNDE' as const,
                delay: zone.delay,
                feeXaf: zone.feeXaf,
              })),
            },
            pickupHours: {
              create: (shop.pickup ?? []).map(
                ([weekday, opensAt, closesAt]) => ({
                  weekday,
                  opensAt,
                  closesAt,
                }),
              ),
            },
          },
          select: { id: true },
        })
      ).id;
    ids.set(shop.slug, id);
  }
  log(
    `${ids.size} shops (${SELLING_SHOPS.length} approved, ${DEMO_SHOPS.length - SELLING_SHOPS.length} applications)`,
  );
  return ids;
}

type SeededCopy = {
  id: string;
  bookId: string;
  storeSlug: string;
  title: string;
  author: string;
  label: string | null;
  isbn: string;
  condition: BookCondition;
  priceXaf: number;
  photoUrl: string | null;
  quantity: number;
  status: string;
};

async function seedBooks(
  prisma: PrismaClient,
  shops: Map<string, string>,
  books: DemoBook[],
): Promise<SeededCopy[]> {
  const copies: SeededCopy[] = [];
  let created = 0;
  let skipped = 0;
  const now = Date.now();
  for (const book of books) {
    const edition = await prisma.bookEdition.findUnique({
      where: { isbn: book.isbn },
      select: { id: true, bookId: true, book: { select: { slug: true } } },
    });
    if (edition && edition.book.slug !== book.slug) {
      skipped++;
      continue;
    }
    const row = await prisma.book.upsert({
      where: { slug: book.slug },
      update: {},
      create: {
        slug: book.slug,
        title: book.title,
        author: book.author,
        language: book.language,
        rayon: book.rayon,
      },
      select: { id: true },
    });
    const editionFacts = {
      publisher: book.publisher,
      publishedYear: book.publishedYear,
      format: null,
    };
    const editionId =
      edition?.id ??
      (
        await prisma.bookEdition.create({
          data: {
            bookId: row.id,
            isbn: book.isbn,
            publisher: book.publisher,
            publishedYear: book.publishedYear,
            factsSource: 'OPEN_LIBRARY',
          },
          select: { id: true },
        })
      ).id;
    for (const copy of plannedCopies(book)) {
      const storeId = shops.get(copy.shop.slug);
      if (!storeId) continue;
      const photoUrl = copy.photo ? `/seed/listings/${copy.photo}.webp` : null;
      let listing = await prisma.listing.findFirst({
        where: { bookId: row.id, storeId, condition: copy.condition },
        select: {
          id: true,
          quantity: true,
          priceXaf: true,
          photoUrl: true,
          status: true,
        },
      });
      if (!listing) {
        const publishedAt = new Date(
          now -
            copy.daysAgo * DAY -
            rand(`${book.slug}:${copy.shop.slug}:h`) * DAY,
        );
        listing = await prisma.listing.create({
          data: {
            bookId: row.id,
            editionId,
            storeId,
            priceXaf: copy.priceXaf,
            condition: copy.condition,
            quantity: copy.quantity,
            photoUrl,
            useEditionCover: copy.condition === 'NEW',
            status: copy.status,
            publishedAt,
            createdAt: publishedAt,
            description: copy.note,
            descriptionLang: copy.note ? 'fr' : null,
          },
          select: {
            id: true,
            quantity: true,
            priceXaf: true,
            photoUrl: true,
            status: true,
          },
        });
        if (copy.quantity > 0)
          await prisma.stockMovement.create({
            data: {
              listingId: listing.id,
              storeId,
              type: 'OPENING_BALANCE',
              delta: copy.quantity,
              quantityAfter: copy.quantity,
              createdAt: publishedAt,
            },
          });
        created++;
      }
      copies.push({
        id: listing.id,
        bookId: row.id,
        storeSlug: copy.shop.slug,
        title: book.title,
        author: book.author,
        label: editionLabel(editionFacts),
        isbn: book.isbn,
        condition: copy.condition,
        priceXaf: listing.priceXaf,
        photoUrl: listing.photoUrl,
        quantity: listing.quantity,
        status: listing.status,
      });
    }
  }
  log(
    `${books.length - skipped} books, ${copies.length} copies (${created} new)${skipped ? `, ${skipped} skipped (ISBN held by another book)` : ''}`,
  );
  return copies;
}

async function seedOrders(
  prisma: PrismaClient,
  users: Map<string, string>,
  shops: Map<string, string>,
  copies: SeededCopy[],
): Promise<void> {
  let created = 0;
  const now = Date.now();
  for (const [index, order] of DEMO_ORDERS.entries()) {
    const buyerId = users.get(order.buyer)!;
    const storeId = shops.get(order.shop);
    const shop = DEMO_SHOPS.find((s) => s.slug === order.shop)!;
    if (!storeId) continue;
    const idempotencyKey = uuidOf(`demo-order:${order.key}`);
    if (
      await prisma.order.findUnique({
        where: { buyerId_idempotencyKey: { buyerId, idempotencyKey } },
        select: { id: true },
      })
    )
      continue;
    // Copies in stock at this shop, picked apart from one order to the next.
    const pool = copies.filter(
      (c) =>
        c.storeSlug === order.shop &&
        c.status === 'PUBLISHED' &&
        c.quantity > 1,
    );
    const lines = Array.from(
      { length: order.books },
      (_, i) => pool[(index * 7 + i * 13) % pool.length]!,
    ).filter((c, i, all) => all.indexOf(c) === i);
    if (lines.length === 0) continue;
    const sellerId = users.get(shop.owner)!;
    const createdAt = new Date(now - order.hoursAgo * HOUR);
    const at = (minutes: number) =>
      new Date(createdAt.getTime() + minutes * 60_000);
    const sold = [
      'PAID',
      'ACCEPTED',
      'READY_FOR_HANDOVER',
      'HANDED_OVER',
    ].includes(order.status);
    const booksXaf = lines.reduce((sum, c) => sum + c.priceXaf, 0);
    // The rates and fees an order placed now would keep (story 08-03).
    const rates = {
      commissionRateBps: commissionRateBps(),
      providerFeeBps: providerFeeBps(),
      buyerShareBps: BUYER_SHARE_BPS_DEFAULT,
    };
    const fees = serviceFees({ booksXaf, rates });
    const address = ADDRESSES[order.buyer]!;
    const zone =
      (shop.zones ?? []).find((z) => z.districts.includes(address.district)) ??
      (shop.zones ?? []).find((z) => z.restOfCity);
    const delivery = order.mode === 'SELLER_DELIVERY' && zone;
    const pickupDay = new Date(createdAt.getTime() + 2 * DAY);
    const date = pickupDay.toISOString().slice(0, 10);
    const weekday = ((pickupDay.getUTCDay() + 6) % 7) + 1;
    const slot = { date, weekday, today: false, from: 540, to: 720 };
    const history: {
      from: OrderStatus | null;
      to: OrderStatus;
      at: Date;
      actorId: string | null;
    }[] = [
      { from: null, to: 'PENDING_PAYMENT', at: createdAt, actorId: buyerId },
    ];
    const steps: OrderStatus[] = {
      PENDING_PAYMENT: [],
      PAYMENT_EXPIRED: ['PAYMENT_EXPIRED'],
      CANCELLED: ['CANCELLED'],
      PAID: ['PAID'],
      ACCEPTED: ['PAID', 'ACCEPTED'],
      READY_FOR_HANDOVER: ['PAID', 'ACCEPTED', 'READY_FOR_HANDOVER'],
      HANDED_OVER: ['PAID', 'ACCEPTED', 'READY_FOR_HANDOVER', 'HANDED_OVER'],
    }[order.status] as OrderStatus[];
    const stepAt: Partial<Record<OrderStatus, Date>> = {
      PAID: at(3),
      ACCEPTED: at(40),
      READY_FOR_HANDOVER: at(180),
      HANDED_OVER: at(26 * 60),
      PAYMENT_EXPIRED: at(15),
      CANCELLED: at(5),
    };
    for (const [i, to] of steps.entries())
      history.push({
        from: history[i]!.to,
        to,
        at: stepAt[to]!,
        actorId:
          to === 'PAID' || to === 'PAYMENT_EXPIRED'
            ? null
            : to === 'CANCELLED'
              ? buyerId
              : sellerId,
      });
    const [{ n }] = await prisma.$queryRaw<
      [{ n: bigint }]
    >`SELECT nextval('order_ref_seq') AS "n"`;
    const deliveryFeeXaf = delivery ? zone.feeXaf : 0;
    await prisma.$transaction(async (tx) => {
      const row = await tx.order.create({
        data: {
          ref: orderRef(createdAt, n),
          buyerId,
          storeId,
          status: order.status,
          mode: delivery ? 'SELLER_DELIVERY' : 'CUSTOMER_PICKUP',
          booksXaf,
          deliveryFeeXaf,
          ...rates,
          ...fees,
          totalXaf: booksXaf + deliveryFeeXaf + fees.buyerFeeXaf,
          holdExpiresAt: at(15),
          idempotencyKey,
          createdAt,
          recipientName: DEMO_USERS.find((u) => u.key === order.buyer)!.name,
          recipientPhone: address.phone,
          recipientPhoneVerified: true,
          termsAcceptedAt: createdAt,
          ...(delivery
            ? {
                zoneLabel: zoneLabel({
                  districts: zone.districts,
                  restOfCity: !!zone.restOfCity,
                  city: 'YAOUNDE',
                }),
                delayLabel: DELAY_LABELS[zone.delay],
                delay: zone.delay,
                restOfCity: zone.restOfCity ? 'YAOUNDE' : null,
                district: address.district,
                addressLine: address.addressLine,
                landmark: address.landmark,
              }
            : {
                pickupAddress: shop.address,
                pickupSlot: slotLabel(slot),
                pickupDay: date,
                pickupFrom: slot.from,
                pickupTo: slot.to,
              }),
          paidAt: sold ? stepAt.PAID : null,
          acceptBy: sold ? new Date(stepAt.PAID!.getTime() + 2 * HOUR) : null,
          acceptedAt: steps.includes('ACCEPTED') ? stepAt.ACCEPTED : null,
          readyAt: steps.includes('READY_FOR_HANDOVER')
            ? stepAt.READY_FOR_HANDOVER
            : null,
          handedOverAt: steps.includes('HANDED_OVER')
            ? stepAt.HANDED_OVER
            : null,
          handedOverBy: steps.includes('HANDED_OVER') ? sellerId : null,
          items: {
            create: lines.map((c) => ({
              listingId: c.id,
              quantity: 1,
              unitPriceXaf: c.priceXaf,
              title: c.title,
              author: c.author,
              editionLabel: c.label,
              isbn: c.isbn,
              condition: c.condition,
              photoUrl: c.photoUrl,
              storeName: shop.name,
              storeDistrict: shop.district,
              pickedAt: steps.includes('READY_FOR_HANDOVER')
                ? stepAt.READY_FOR_HANDOVER
                : null,
            })),
          },
          history: { create: history },
        },
        select: { id: true },
      });
      if (steps.includes('HANDED_OVER'))
        await tx.handoverCodeAttempt.create({
          data: {
            orderId: row.id,
            actorId: sellerId,
            ok: true,
            createdAt: stepAt.HANDED_OVER,
          },
        });
      // Each line was held at checkout (story 05-02), then sold at payment or released, as the app does.
      for (const c of lines) {
        const ended = sold
          ? 'CONVERTED'
          : order.status === 'CANCELLED'
            ? 'RELEASED'
            : 'EXPIRED';
        const endedAt = sold ? stepAt.PAID! : stepAt[order.status]!;
        const hold = await tx.stockReservation.create({
          data: {
            listingId: c.id,
            storeId,
            quantity: 1,
            status: ended,
            holderRef: row.id,
            idempotencyKey,
            expiresAt: at(15),
            createdAt,
            endedAt,
          },
          select: { id: true },
        });
        await tx.stockMovement.create({
          data: {
            listingId: c.id,
            storeId,
            type: 'RESERVATION',
            delta: 0,
            heldDelta: 1,
            quantityAfter: c.quantity,
            reservationId: hold.id,
            createdAt,
          },
        });
        if (!sold) {
          await tx.stockMovement.create({
            data: {
              listingId: c.id,
              storeId,
              type: 'RESERVATION_RELEASE',
              delta: 0,
              heldDelta: -1,
              quantityAfter: c.quantity,
              reservationId: hold.id,
              createdAt: endedAt,
            },
          });
          continue;
        }
        const copy = await tx.listing.update({
          where: { id: c.id },
          data: { quantity: { decrement: 1 } },
          select: { quantity: true },
        });
        c.quantity = copy.quantity;
        await tx.stockMovement.create({
          data: {
            listingId: c.id,
            storeId,
            type: 'SALE',
            delta: -1,
            heldDelta: -1,
            quantityAfter: copy.quantity,
            reservationId: hold.id,
            createdAt: endedAt,
          },
        });
      }
    });
    created++;
  }
  log(`${created} new orders (${DEMO_ORDERS.length} in the demo)`);
}

async function seedReaders(
  prisma: PrismaClient,
  users: Map<string, string>,
  shops: Map<string, string>,
  copies: SeededCopy[],
  books: DemoBook[],
): Promise<void> {
  const readers = ['reader', 'reader-en', 'reader-2', 'reader-3'];
  const inStock = copies.filter(
    (c) => c.status === 'PUBLISHED' && c.quantity > 0,
  );
  let shelved = 0;
  for (const [r, key] of readers.entries()) {
    const userId = users.get(key)!;
    const address = ADDRESSES[key]!;
    const name = DEMO_USERS.find((u) => u.key === key)!.name;
    if (
      !(await prisma.deliveryAddress.findFirst({
        where: { userId },
        select: { id: true },
      }))
    )
      await prisma.deliveryAddress.create({
        data: {
          userId,
          label: 'Maison',
          recipientName: name,
          phone: address.phone,
          city: 'YAOUNDE',
          district: address.district,
          addressLine: address.addressLine,
          landmark: address.landmark,
          phoneVerifiedAt: new Date(),
        },
      });
    // The shelf: eight books of the reader's taste (English books for the English reader).
    const taste = inStock.filter(
      (c) =>
        (key === 'reader-en') ===
        (books.find((b) => b.isbn === c.isbn)?.language === 'en'),
    );
    for (let i = 0; i < 8; i++) {
      const copy = taste[(r * 31 + i * 17) % taste.length]!;
      const done = await prisma.shelfItem.upsert({
        where: { userId_listingId: { userId, listingId: copy.id } },
        update: {},
        create: {
          userId,
          listingId: copy.id,
          seenPriceXaf: copy.priceXaf,
          seenInStock: true,
          createdAt: new Date(Date.now() - (i + 1) * DAY),
        },
      });
      if (done) shelved++;
    }
  }
  // A cart waiting for the main reader: two books of one shop (rule S5).
  const readerId = users.get('reader')!;
  const cartShop = 'le-rayon-business-mendong';
  const cartStoreId = shops.get(cartShop);
  if (
    cartStoreId &&
    !(await prisma.cart.findUnique({
      where: { userId: readerId },
      select: { id: true },
    }))
  ) {
    const lines = inStock.filter((c) => c.storeSlug === cartShop).slice(3, 5);
    await prisma.cart.create({
      data: {
        userId: readerId,
        storeId: cartStoreId,
        items: { create: lines.map((c) => ({ listingId: c.id, quantity: 1 })) },
      },
    });
  }
  // Requests (epic 11): books the readers look for, one answered by a demo shop.
  const requests = [
    {
      key: 'reader',
      title: 'The Lean Startup',
      author: 'Eric Ries',
      details: 'En anglais de préférence, même usé.',
    },
    {
      key: 'reader-2',
      title: 'Le management de l’entreprise africaine',
      author: null,
      details: 'Pour un cours de gestion à l’université.',
    },
    {
      key: 'reader-3',
      title: 'Comptabilité générale OHADA',
      author: null,
      details: null,
    },
  ];
  for (const [i, request] of requests.entries()) {
    const userId = users.get(request.key)!;
    if (
      await prisma.bookRequest.findFirst({
        where: { userId, title: request.title },
        select: { id: true },
      })
    )
      continue;
    const createdAt = new Date(Date.now() - (i + 1) * 2 * DAY);
    const row = await prisma.bookRequest.create({
      data: {
        userId,
        title: request.title,
        author: request.author,
        details: request.details,
        city: 'YAOUNDE',
        createdAt,
        expiresAt: new Date(createdAt.getTime() + 60 * DAY),
      },
      select: { id: true },
    });
    const answering = shops.get('kiosque-ngoa-ekelle');
    if (i === 1 && answering)
      await prisma.requestAnswer.create({
        data: {
          requestId: row.id,
          storeId: answering,
          priceXaf: 5000,
          condition: 'GOOD',
          availability: 'ORDER_7_DAYS',
        },
      });
  }
  // Two ideas for the admin's inbox (« Idées »).
  const ideas = [
    {
      key: 'reader',
      role: 'READER' as const,
      text: 'Ce serait bien de pouvoir suivre une boutique pour voir ses nouveaux livres.',
      page: '/fr/stores',
    },
    {
      key: 'seller-bastos',
      role: 'SELLER' as const,
      text: 'Pouvoir imprimer une étiquette pour chaque colis prêt.',
      page: '/fr/seller/orders',
    },
  ];
  for (const idea of ideas) {
    const authorId = users.get(idea.key)!;
    if (
      !(await prisma.idea.findFirst({
        where: { authorId, text: idea.text },
        select: { id: true },
      }))
    )
      await prisma.idea.create({
        data: {
          authorId,
          role: idea.role,
          locale: 'fr',
          text: idea.text,
          page: idea.page,
        },
      });
  }
  log(
    `readers: addresses, ${shelved} shelf rows, a cart, ${requests.length} requests, ${ideas.length} ideas`,
  );
}

/** `--covers`: each demo edition's cover, looked up at Open Library and copied to Cloudinary as the app does. */
async function seedCovers(
  prisma: PrismaClient,
  books: DemoBook[],
): Promise<void> {
  const images = readImagesConfig();
  if (!images)
    throw new Error(
      'Cloudinary is not configured in apps/api/.env: no cover can be kept',
    );
  const host = new ImageHost(
    images,
    new CloudinaryAssetStore(images, fetch, 60_000),
  );
  const source = new OpenLibraryCovers(
    {
      contact:
        process.env.OPEN_LIBRARY_CONTACT?.trim() || 'dev-seed@binah.invalid',
      version: 'demo-seed',
    },
    fetch,
    // The covers host often answers in more than the app's 8 s (archive.org): a seed can wait.
    60_000,
  );
  const known = new Set(
    (
      await prisma.editionCover.findMany({
        where: { isbn: { in: books.map((b) => b.isbn) } },
        select: { isbn: true },
      })
    ).map((c) => c.isbn),
  );
  let found = 0;
  let none = 0;
  for (const book of books.filter((b) => !known.has(b.isbn))) {
    // Open Library allows 100 cover lookups a 5 minutes per address: one every 3.2 s.
    await new Promise((resolve) => setTimeout(resolve, 3_200));
    let cover;
    try {
      cover = await source.find(book.isbn);
    } catch (error) {
      // Left unknown: the next `seed:demo:covers` asks again. Past its limit, Open Library
      // answers 403 or 429: wait a minute before the next one.
      const message = (error as Error).message;
      console.warn(`seed:demo — cover of ${book.isbn} not read (${message})`);
      if (/HTTP (403|429)/.test(message))
        await new Promise((resolve) => setTimeout(resolve, 60_000));
      continue;
    }
    const now = new Date();
    if (!cover) {
      await prisma.editionCover.create({
        data: { isbn: book.isbn, status: 'NONE', checkedAt: now },
      });
      none++;
      continue;
    }
    let report;
    try {
      report = await host.copyCover(cover.bytes, cover.type, book.isbn);
    } catch (error) {
      // Cloudinary did not answer: left unknown, the next run copies it.
      console.warn(
        `seed:demo — cover of ${book.isbn} not copied (${(error as Error).message})`,
      );
      continue;
    }
    await prisma.editionCover.create({
      data: {
        isbn: book.isbn,
        status: 'FOUND',
        source: 'OPEN_LIBRARY',
        sourceId: cover.sourceId,
        url: host.url(report.publicId, report.version),
        publicId: report.publicId,
        width: report.width,
        height: report.height,
        checkedAt: now,
      },
    });
    found++;
  }
  log(
    `covers: ${found} found, ${none} without a cover, ${known.size} already known`,
  );
}

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is missing');
  const refusal = demoSeedRefusal(connectionString, process.env);
  if (refusal) throw new Error(`Demo seed refused: ${refusal}`);
  const books = JSON.parse(
    readFileSync(join(here, 'seed-demo', 'books.json'), 'utf8'),
  ) as DemoBook[];
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });
  try {
    if (process.argv.includes('--covers'))
      return await seedCovers(prisma, books);
    const users = await seedUsers(prisma, demoPassword(process.env));
    const shops = await seedShops(prisma, users);
    const copies = await seedBooks(prisma, shops, books);
    await seedOrders(prisma, users, shops, copies);
    await seedReaders(prisma, users, shops, copies, books);
    log(
      `done. Admin authenticator secret (dev only): ${base32Encode(DEMO_TOTP_SECRET)}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
