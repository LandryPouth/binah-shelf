import type { Prisma } from '../generated/prisma/client.js';
import type { City } from '../generated/prisma/enums.js';

/**
 * What the connected home (story 11-07, module `home`) reads of a reader's requests, through
 * `requests/public`: « Demande exaucée » and, when they never had a book delivered, the city of
 * their last request (owner decision 6). The reader's own requests only; a request the owner hid
 * is never shown.
 */
type Db = Pick<Prisma.TransactionClient, 'bookRequest'>;

/** « 2 boutiques ont Le Monde s'effondre · dès 5 500 F ». */
export type FoundRequest = { requestId: string; title: string; bookId: string | null; shops: number; priceXaf: number };

/** The reader's latest found request (11-04), not hidden; null when none. */
export async function latestFoundRequest(db: Db, userId: string): Promise<FoundRequest | null> {
  const row = await db.bookRequest.findFirst({
    where: { userId, status: 'FOUND', hiddenAt: null, foundAt: { not: null } },
    orderBy: [{ foundAt: 'desc' }, { id: 'desc' }],
    select: { id: true, title: true, bookId: true, foundShops: true, foundPriceXaf: true },
  });
  if (!row || row.foundShops === null || row.foundPriceXaf === null) return null;
  return { requestId: row.id, title: row.title, bookId: row.bookId, shops: row.foundShops, priceXaf: row.foundPriceXaf };
}

/** The city of the reader's latest request, whatever its status; null when they never asked. */
export async function lastRequestCity(db: Db, userId: string): Promise<City | null> {
  const row = await db.bookRequest.findFirst({ where: { userId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { city: true } });
  return row?.city ?? null;
}
