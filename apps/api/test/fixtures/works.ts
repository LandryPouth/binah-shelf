import type { Prisma } from '../../src/generated/prisma/client.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';

/** What a test's Prisma client needs to write a work (the app's service, or a bare client). */
type Writes = Pick<PrismaService, 'book'>;

/**
 * A work and its one edition (story 04-01: every copy names an edition of its work). Answers the
 * book, plus `editionId` for its copies (`listing.create({ data: { bookId, editionId, … } })`).
 * Its rayon and language are `ROMANS` and `fr` unless given (the database's defaults before
 * story 04-07 made them optional; `null` writes a book without them).
 */
export async function createWork(
  prisma: Writes,
  data: Prisma.BookUncheckedCreateInput,
  edition: Omit<Prisma.BookEditionUncheckedCreateInput, 'bookId'> = {},
) {
  const { editions, ...book } = await prisma.book.create({
    data: { rayon: 'ROMANS', language: 'fr', ...data, editions: { create: edition } },
    include: { editions: { select: { id: true } } },
  });
  return { ...book, editionId: editions[0]!.id };
}
