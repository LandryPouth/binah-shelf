import { inStockOffersOf } from '../catalog/public/index.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { City } from '../generated/prisma/enums.js';
import { type AcceptedCondition, foundFacts, offerFits } from './request-rules.js';

/**
 * What the connected home (story 11-07, module `home`) reads of a reader's requests, through
 * `requests/public`: « Demande exaucée » and, when they never had a book delivered, the city of
 * their last request (owner decision 6). The reader's own requests only; a request the owner hid
 * is never shown.
 */
type Db = Pick<Prisma.TransactionClient, 'bookRequest' | '$queryRaw'>;

/** « 2 boutiques ont Le Monde s'effondre · dès 5 500 F ». */
export type FoundRequest = { requestId: string; title: string; bookId: string | null; shops: number; priceXaf: number };

/**
 * How many of a reader's found requests the home reads at most, newest first: each one's offers are a query
 * of their own. Past it, an older one with a copy is left to « Mes demandes ».
 */
const FOUND_READ_MAX = 20;

/**
 * The reader's latest found request (11-04), not hidden, that still has something to show; null when
 * none. Of a request with a book, the shops and price are those of the offers that still fit, read
 * now, as « Mes demandes » says them (story 15-12): none left, the one found before it is read.
 */
export async function latestFoundRequest(db: Db, userId: string): Promise<FoundRequest | null> {
  // Newest first, until one has a copy.
  const rows = await db.bookRequest.findMany({
    where: { userId, status: 'FOUND', hiddenAt: null, foundAt: { not: null } },
    orderBy: [{ foundAt: 'desc' }, { id: 'desc' }],
    take: FOUND_READ_MAX,
    select: { id: true, title: true, bookId: true, city: true, acceptedCondition: true, foundShops: true, foundPriceXaf: true },
  });
  for (const row of rows) {
    if (row.foundShops === null || row.foundPriceXaf === null) continue;
    const found = { requestId: row.id, title: row.title, bookId: row.bookId };
    if (!row.bookId) return { ...found, shops: row.foundShops, priceXaf: row.foundPriceXaf };
    const asked = { city: row.city, acceptedCondition: row.acceptedCondition as AcceptedCondition };
    const fitting = (await inStockOffersOf(db, row.bookId)).filter((offer) => offerFits(asked, offer));
    if (fitting.length === 0) continue;
    const facts = foundFacts(fitting);
    return { ...found, shops: facts.foundShops, priceXaf: facts.foundPriceXaf };
  }
  return null;
}

/** The city of the reader's latest request, whatever its status; null when they never asked. */
export async function lastRequestCity(db: Db, userId: string): Promise<City | null> {
  const row = await db.bookRequest.findFirst({ where: { userId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { city: true } });
  return row?.city ?? null;
}
