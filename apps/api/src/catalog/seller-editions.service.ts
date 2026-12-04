import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/errors/api-error.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SearchQuery } from './search-query.js';
import { matches, normaliseQuery, rank, SEARCH_STATEMENT_TIMEOUT_MS, stoppedByTimeout } from './search.service.js';
import type { SellerEditionDto } from './seller-editions.dto.js';

/** Editions « Quel livre ? » shows at most (story 04-02). */
export const SELLER_EDITIONS_MAX = 10;

/** What a copy needs of its edition: its work, for the listing's composite key and the link to the book page. */
export type EditionOfWork = { editionId: string; bookId: string; bookSlug: string; title: string };

/**
 * The catalogue as a seller sees it (story 04-02): every edition of the catalogue, in stock
 * anywhere or not (every edition is approved until story 04-04 brings pending ones). Found
 * as readers find books (title, author, publisher, ISBN; 06-01's normalisation, the same
 * matching as the search), never through the copies. Reads only Book and BookEdition.
 */
@Injectable()
export class SellerEditionsService {
  /** Overridable by a test. */
  statementTimeoutMs = SEARCH_STATEMENT_TIMEOUT_MS;

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Up to SELLER_EDITIONS_MAX editions of the works `query` matches: an ISBN's own edition
   * first, then the search's rank (exact title, title, author, the rest), then by title and
   * the newest edition. Every value a bound parameter.
   */
  async find(query: SearchQuery): Promise<SellerEditionDto[]> {
    try {
      const normalised = await normaliseQuery(this.prisma, query);
      // An ISBN: its own edition first. Words: the search's rank. (Never a bare integer: ORDER BY reads it as a column's position.)
      const first = query.kind === 'isbn' ? Prisma.sql`CASE WHEN e."isbn" = ${query.digits} THEN 0 ELSE 1 END` : rank(query, normalised);
      const [, rows] = await this.prisma.$transaction([
        this.prisma.$executeRaw`SELECT set_config('statement_timeout', ${String(this.statementTimeoutMs)}, true)`,
        this.prisma.$queryRaw<SellerEditionDto[]>(Prisma.sql`
          SELECT e."id", b."title", b."author", e."publisher", e."format", e."publishedYear", e."isbn"
          FROM "Book" b
          JOIN "BookEdition" e ON e."bookId" = b."id"
          WHERE ${matches(query, normalised)}
          ORDER BY ${first}, b."title", e."publishedYear" DESC NULLS LAST, e."id"
          LIMIT ${SELLER_EDITIONS_MAX}`),
      ]);
      return rows;
    } catch (error) {
      if (stoppedByTimeout(error))
        throw new ApiError(HttpStatus.SERVICE_UNAVAILABLE, 'SEARCH_TOO_SLOW', 'La recherche a pris trop de temps. Essayez des mots plus précis.');
      throw error;
    }
  }
}

/** The edition `editionId` and its work, read with `db` (a transaction's client), or null when there is none. */
export async function editionOfWork(db: Pick<Prisma.TransactionClient, 'bookEdition'>, editionId: string): Promise<EditionOfWork | null> {
  const edition = await db.bookEdition.findUnique({
    where: { id: editionId },
    select: { id: true, bookId: true, book: { select: { slug: true, title: true } } },
  });
  return edition && { editionId: edition.id, bookId: edition.bookId, bookSlug: edition.book.slug, title: edition.book.title };
}
