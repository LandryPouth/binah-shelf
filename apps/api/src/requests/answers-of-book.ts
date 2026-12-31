import type { InStockOffer } from '../catalog/public/index.js';
import { inStockOffersOf, worksOfBooks } from '../catalog/public/index.js';
import { Prisma } from '../generated/prisma/client.js';
import type { BookCondition, City } from '../generated/prisma/enums.js';
import { type AcceptedCondition, offerFits } from './request-rules.js';
import { foundFacts } from './request-sweeps.service.js';

/** What the rule reads of an answer: its copy's book now, and the book recorded (kept once the copy is gone). */
export type AnsweredWith = { id: string; bookId: string | null; copy: { bookId: string } | null };

/**
 * Story 15-12: an answer is of its request's book while the current book of its copy (or the book it
 * recorded, once the copy is gone) has the work of the request's book. Two titles the admin
 * separates stop being one book, and the answers that used the other one are no longer listed. A
 * request with no book, or an answer with neither, keeps the older rule: listed. Answers the ids of
 * the answers to leave out.
 */
export async function answersOfAnotherBook(
  db: Pick<Prisma.TransactionClient, '$queryRaw'>,
  requests: Array<{ bookId: string | null; answers: AnsweredWith[] }>,
): Promise<Set<string>> {
  const pairs = requests.flatMap((request) =>
    request.answers.flatMap((answer) => {
      const given = answer.copy?.bookId ?? answer.bookId;
      return request.bookId && given && given !== request.bookId ? [{ id: answer.id, asked: request.bookId, given }] : [];
    }),
  );
  const works = await worksOfBooks(db, [...new Set(pairs.flatMap((pair) => [pair.asked, pair.given]))]);
  return new Set(pairs.filter((pair) => works.get(pair.asked) !== works.get(pair.given)).map((pair) => pair.id));
}

/**
 * What a separation of two titles changes for the requests (`TitlesSeparatedHooks`, inside the
 * removal's transaction, after the works' keys), `bookIds` being the printings of both titles. Each
 * found, not hidden request of them, locked in id order:
 * - a shop still sells its book as asked: found stays, its recorded facts rewritten from those offers
 *   (the home's « Demande exaucée » reads them);
 * - else a copy put on sale for it is of its book: found stays, the facts from those answers;
 * - else it is still within its 60 days: open again, with no found facts;
 * - else unchanged (« Trouvés » already lists no shop).
 */
export async function afterTitlesSeparated(tx: Prisma.TransactionClient, bookIds: string[], now = new Date()): Promise<void> {
  const locked = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT "id" FROM "BookRequest"
    WHERE "bookId" = ANY (${bookIds}::uuid[]) AND "status" = 'FOUND' AND "hiddenAt" IS NULL
    ORDER BY "id"
    FOR NO KEY UPDATE`);
  if (locked.length === 0) return;
  const requests = await tx.bookRequest.findMany({
    where: { id: { in: locked.map((row) => row.id) } },
    orderBy: { id: 'asc' },
    select: {
      id: true,
      bookId: true,
      city: true,
      acceptedCondition: true,
      expiresAt: true,
      answers: {
        where: { store: { status: 'APPROVED' } },
        select: {
          id: true,
          bookId: true,
          storeId: true,
          priceXaf: true,
          condition: true,
          availability: true,
          copy: { select: { bookId: true } },
          store: { select: { name: true, city: true } },
        },
      },
    },
  });
  const other = await answersOfAnotherBook(tx, requests);
  const offersOf = new Map<string, InStockOffer[]>();
  for (const request of requests) {
    const bookId = request.bookId!;
    if (!offersOf.has(bookId)) offersOf.set(bookId, await inStockOffersOf(tx, bookId));
    const asked = { city: request.city as City, acceptedCondition: request.acceptedCondition as AcceptedCondition };
    let fitting = offersOf.get(bookId)!.filter((offer) => offerFits(asked, offer));
    if (fitting.length === 0) {
      // An answer by a copy has its condition and no availability (as `answerView` reads it).
      fitting = request.answers
        .filter((answer) => !other.has(answer.id) && answer.condition !== null && answer.availability === null)
        .map((answer) => ({
          storeId: answer.storeId,
          storeName: answer.store.name,
          city: answer.store.city as City,
          condition: answer.condition as BookCondition,
          priceXaf: answer.priceXaf,
          title: '',
          language: null,
        }));
    }
    if (fitting.length > 0) await tx.bookRequest.update({ where: { id: request.id }, data: foundFacts(fitting) });
    else if (request.expiresAt > now)
      await tx.bookRequest.update({
        where: { id: request.id },
        data: { status: 'OPEN', foundAt: null, foundShops: null, foundPriceXaf: null, foundShopName: null, foundCondition: null },
      });
  }
}
