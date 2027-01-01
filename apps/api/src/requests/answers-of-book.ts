import type { InStockOffer } from '../catalog/public/index.js';
import { inStockOffersOf, worksOfBooks } from '../catalog/public/index.js';
import { Prisma } from '../generated/prisma/client.js';
import type { BookCondition, City } from '../generated/prisma/enums.js';
import { type AcceptedCondition, foundFacts, offerFits } from './request-rules.js';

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
 * removal's transaction, after the works' keys), `bookIds` being the printings of both titles. Only
 * those found with a printing no longer of their work (or with none recorded) are looked at again:
 * a copy of their own book sold since is not the removal's doing.
 */
export async function afterTitlesSeparated(tx: Prisma.TransactionClient, bookIds: string[], now = new Date()): Promise<void> {
  await recheckFound(tx, Prisma.sql`r."bookId" = ANY (${bookIds}::uuid[]) AND (cardinality(r."foundBookIds") = 0 OR ${FOUND_WITH_ANOTHER_WORK})`, now);
}

/**
 * SQL over the request `r`: one of the printings it was found with is no longer of the work of the book
 * it asks for (story 15-12: a pair ended, whatever ended it). A copy sold leaves its printing in the work.
 */
export const FOUND_WITH_ANOTHER_WORK = Prisma.sql`EXISTS (SELECT 1 FROM "Book" asked JOIN "Book" given ON given."workId" <> asked."workId"
  WHERE asked."id" = r."bookId" AND given."id" = ANY (r."foundBookIds"))`;

/**
 * Looks again at the found, not hidden requests of `which` (SQL over `r`), locked in id order, after
 * the works' keys:
 * - a shop still sells its book as asked: found stays, its recorded facts rewritten from those offers;
 * - else a copy put on sale for it is of its book: found stays, the facts from those answers;
 * - else no printing it was found with is still of its book, and it is within its 60 days: open
 *   again, with no found facts (a copy merely sold opens nothing);
 * - else its facts are left (« Trouvés » already lists no shop), and only the printings still of its
 *   book stay recorded: it is not looked at again.
 */
export async function recheckFound(tx: Prisma.TransactionClient, which: Prisma.Sql, now: Date): Promise<void> {
  const locked = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT r."id" FROM "BookRequest" r
    WHERE ${which} AND r."status" = 'FOUND' AND r."hiddenAt" IS NULL
    ORDER BY r."id"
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
      foundBookIds: true,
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
  const works = await worksOfBooks(tx, [...new Set(requests.flatMap((request) => [request.bookId!, ...request.foundBookIds]))]);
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
          // With neither a copy nor a book recorded, the answer is listed as of the book asked for.
          bookId: answer.copy?.bookId ?? answer.bookId ?? bookId,
        }));
    }
    const stillOfTheBook = request.foundBookIds.filter((id) => works.get(id) === works.get(bookId));
    if (fitting.length > 0) await tx.bookRequest.update({ where: { id: request.id }, data: foundFacts(fitting) });
    else if (stillOfTheBook.length === 0 && request.expiresAt > now)
      await tx.bookRequest.update({
        where: { id: request.id },
        data: { status: 'OPEN', foundAt: null, foundShops: null, foundPriceXaf: null, foundShopName: null, foundCondition: null, foundBookIds: [] },
      });
    else await tx.bookRequest.update({ where: { id: request.id }, data: { foundBookIds: stillOfTheBook } });
  }
}
