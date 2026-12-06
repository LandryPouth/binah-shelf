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
 * The catalogue as a seller sees it (story 04-02): every edition, in stock anywhere or not. No
 * review (story 04-08, decided by the owner on 05/12/2026): every reference is visible to every
 * seller as soon as a shop created it. Found as readers find books (title, author, publisher,
 * ISBN; 06-01's normalisation, the same matching as the search: every edition is in the search
 * text), never through the copies. Reads only Book and BookEdition.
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
          SELECT e."id", b."id" AS "workId", b."title", b."author", e."publisher", e."format", e."publishedYear", e."isbn",
                 b."language", b."rayon"::text AS "rayon", e."pages"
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

/**
 * A copy's edition changed between the seller's read and their write (another tab of the same
 * shop moved the copy, or a race lost on every run): 409, the seller searches the book again.
 * The code predates story 04-08 (the desk's decisions, 04-05); the web reloads on it.
 */
export const referenceDecided = () =>
  new ApiError(HttpStatus.CONFLICT, 'REFERENCE_DECIDED', 'Ce livre vient de changer : cherchez-le à nouveau pour y ajouter votre exemplaire.');

/** The edition `editionId` and its work, read inside `tx`; null for an unknown one. Every reference is any seller's (story 04-08). */
export async function editionOfWork(tx: Pick<Prisma.TransactionClient, 'bookEdition'>, editionId: string): Promise<EditionOfWork | null> {
  const edition = await tx.bookEdition.findUnique({
    where: { id: editionId },
    select: { id: true, bookId: true, book: { select: { slug: true, title: true } } },
  });
  return edition && toEditionOfWork(edition);
}

/** An edition row (with its work) as a copy needs it. */
export function toEditionOfWork(edition: { id: string; bookId: string; book: { slug: string; title: string } }): EditionOfWork {
  return { editionId: edition.id, bookId: edition.bookId, bookSlug: edition.book.slug, title: edition.book.title };
}
